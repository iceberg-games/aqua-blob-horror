# Deploying Aqua Blob Horror (not deployed yet - needs a grown-up's OK and account)
This folder is deploy-ready as ONE Node web service:
- `npm start` runs `node server/index.js`: serves the built game from `dist-local/` AND the multiplayer WebSocket at `/ws`,
  on `process.env.PORT` (default 8787).
- The client connects to the same host it was loaded from (`wss://` on https, `ws://` on http), so no config is needed.
- `dist-local/` is already built and included. Rebuild after changes with `npm install && npm run build`.

Render (free): New > Web Service from this folder/repo (or "Blueprint" with render.yaml).
  Build command: `npm install --omit=dev`   Start command: `npm start`   Node 20+.
Other Node hosts (Railway, Fly, Glitch...): same two commands.
Local test: `npm install && npm start` then open http://localhost:8787
