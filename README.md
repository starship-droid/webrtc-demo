# walkie
Live Demo: https://webrtc-demo-srh6.onrender.com/

Peer-to-peer voice calls in the browser using WebRTC, with a lightweight WebSocket signaling server.

![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen) ![License](https://img.shields.io/badge/license-ISC-blue)

## How it works

1. Users open the same URL and are assigned a device name automatically
2. A WebSocket server handles signaling — peer discovery, offer/answer exchange, and ICE candidates
3. Audio streams are sent directly between browsers via WebRTC (peer-to-peer)
4. No audio ever touches the server

## Stack

- **Frontend** — Single-file HTML/CSS/JS, no build step
- **Backend** — Express + `ws` (WebSocket)
- **Voice** — WebRTC with Google STUN servers
- **Deploy** — Render (see `render.yaml`)

## Running locally

```bash
npm install
npm run dev
```

The dev server generates a self-signed TLS certificate on the fly (required for `getUserMedia`). Open the printed URL and accept the browser's certificate warning.

To call between devices on the same network, open the **Network** URL shown in the terminal on each device.

## Deploying to Render

The included `render.yaml` defines a free-tier web service. Push to a connected repo and Render handles the rest — HTTPS and WSS are provided by Render's reverse proxy.

## Project structure

```
server.js          — Express + WebSocket signaling server
public/index.html  — Full client app (UI, WebRTC, state machine)
render.yaml        — Render deploy config
```

## License

ISC
