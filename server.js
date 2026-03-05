const express         = require("express");
const http            = require("http");
const https           = require("https");
const WebSocket       = require("ws");
const { execSync }    = require("child_process");
const fs              = require("fs");
const os              = require("os");
const path            = require("path");
const crypto          = require("crypto");

const isProd = process.env.NODE_ENV === "production" || !!process.env.RENDER;

// ── TLS cert via OpenSSL (local dev only) ─────────────────────────────────────
function generateCert() {
  const localIPs = Object.values(os.networkInterfaces()).flat()
    .filter(n => n.family === "IPv4")
    .map(n => n.address);

  const altLines = [
    "DNS.1 = localhost",
    ...localIPs.map((ip, i) => `IP.${i + 1} = ${ip}`),
  ].join("\n");

  const dir      = fs.mkdtempSync(path.join(os.tmpdir(), "webrtc-"));
  const cfgFile  = path.join(dir, "req.cnf");
  const keyFile  = path.join(dir, "key.pem");
  const certFile = path.join(dir, "cert.pem");

  fs.writeFileSync(cfgFile, [
    "[req]",
    "distinguished_name = dn",
    "x509_extensions    = v3",
    "prompt             = no",
    "[dn]",
    "CN = localhost",
    "[v3]",
    "subjectAltName = @alt",
    "[alt]",
    altLines,
  ].join("\n"));

  execSync(
    `openssl req -x509 -nodes -newkey rsa:2048 -days 365` +
    ` -keyout "${keyFile}" -out "${certFile}"` +
    ` -config "${cfgFile}" -extensions v3`,
    { stdio: "pipe" }
  );

  const key  = fs.readFileSync(keyFile,  "utf8");
  const cert = fs.readFileSync(certFile, "utf8");
  fs.rmSync(dir, { recursive: true });
  return { key, cert };
}

// ── App ───────────────────────────────────────────────────────────────────────
const app = express();
let server;

if (isProd) {
  // Production: plain HTTP — Render's reverse proxy provides HTTPS + WSS
  server = http.createServer(app);
} else {
  // Local dev: self-signed HTTPS so getUserMedia works
  const pems = generateCert();
  server = https.createServer({ key: pems.key, cert: pems.cert }, app);
}

const wss = new WebSocket.Server({ server });

app.use(express.static("public"));

// Map<id, { ws, name }>
const clients = new Map();

function broadcastPeers() {
  const peers = [...clients.entries()].map(([id, { name }]) => ({ id, name }));
  for (const [id, { ws }] of clients) {
    if (ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: "peers", peers, selfId: id }));
  }
}

wss.on("connection", ws => {
  const id = crypto.randomBytes(4).toString("hex");
  clients.set(id, { ws, name: "Unknown" });

  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    // Client announces its name after connecting
    if (msg.type === "join") {
      clients.get(id).name = String(msg.name || "Unknown").slice(0, 40);
      broadcastPeers();
      return;
    }

    // Forward directed signaling (offer / answer / candidate / hangup / decline)
    if (msg.to && clients.has(msg.to)) {
      const tgt = clients.get(msg.to);
      if (tgt.ws.readyState === WebSocket.OPEN)
        tgt.ws.send(JSON.stringify({ ...msg, from: id, fromName: clients.get(id)?.name }));
    }
  });

  ws.on("close", () => {
    clients.delete(id);
    broadcastPeers();
  });
});

// ── Start (auto-finds a free port if the preferred one is taken) ──────────────
const PREFERRED_PORT = parseInt(process.env.PORT) || 3000;

function printBanner(port) {
  const line = "─".repeat(50);
  console.log(line);
  console.log("  WebRTC prototype" + (isProd ? " (production)" : " (local dev)"));
  console.log(line);
  if (isProd) {
    console.log(`  Listening on port ${port}`);
  } else {
    const networkIPs = Object.values(os.networkInterfaces()).flat()
      .filter(n => n.family === "IPv4" && !n.internal)
      .map(n => n.address);
    console.log(`  Local   →  https://localhost:${port}`);
    networkIPs.forEach(ip => console.log(`  Network →  https://${ip}:${port}`));
    console.log(line);
    console.log("  ⚠  Open the URL in each browser/device and accept");
    console.log("     the self-signed cert warning before calling.");
  }
  console.log(line);
}

function listen(port) {
  server.listen(port, "0.0.0.0")
    .on("listening", () => printBanner(port))
    .on("error", err => {
      if (err.code === "EADDRINUSE") {
        console.log(`  Port ${port} in use, trying ${port + 1}…`);
        server.close();
        listen(port + 1);
      } else {
        throw err;
      }
    });
}

listen(PREFERRED_PORT);
