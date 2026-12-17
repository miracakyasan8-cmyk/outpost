# OUTPOST real-time room service

This is the persistent Colyseus WebSocket server. Keep the Vite client on Vercel and deploy this directory as a separate Railway service with the service root set to `server/`. Railway provides `PORT`; `/health` is the health check.

## Local

```sh
npm install
npm start
```

The room service listens on `PORT` (default `2567`). Start the web client with `VITE_ROOM_SERVER_URL=http://localhost:2567` in the repository root. Use `wss://`/`https://` for the deployed Railway domain.

## Vercel

Set the project environment variable `VITE_ROOM_SERVER_URL` to the Railway public URL for Preview and Production, then redeploy the web client. No secret is exposed to the browser. Rooms are memory-resident; deploy one Railway replica until a shared Colyseus presence/driver is configured for horizontal scaling.

## Room protocol

- Six-character case-insensitive room code, max 10 slots and 5 slots per team.
- The server assigns host status, checks team capacity, rejects non-host bot/kick/start operations, and chooses the next host if the current host leaves.
- Room presence, ready/team state, bot slots and match-start seed are broadcast from the server.
- The server throttles player-input messages to at most ~22 Hz, validates ranges and permits a short reconnection seat reservation.
- `node test/room.integration.js` exercises two WebSocket clients against a local server.

The existing Three.js combat loop is still client-simulated. The room service relays validated inputs and accepts host world snapshots, but hit validation, authoritative round/C4 simulation, and reconciliation of remote actors with the current bot simulation must be completed before treating online matches as competitive/cheat-resistant.
