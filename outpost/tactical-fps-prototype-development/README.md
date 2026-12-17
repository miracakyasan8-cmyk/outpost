# OUTPOST

OUTPOST is a mobile-friendly, browser-based tactical FPS prototype built with React, Three.js and Vite. It includes a local bot match mode and an online room lobby powered by Colyseus.

## Run the client

```sh
pnpm install
pnpm dev
```

## Run the Colyseus room server

```sh
pnpm --dir server install
pnpm --dir server dev
```

Set `VITE_ROOM_SERVER_URL=ws://localhost:2567` in the root `.env.local` for local lobbies. For Vercel, set that variable to the Railway public WebSocket URL (typically `wss://...`) for Preview and Production, then redeploy.

The room server supports room codes, live rosters, teams, readiness, host controls, bot slots, reconnect reservations and host transfer. The current FPS engine remains locally simulated: remote-player rendering, authoritative movement/damage, and shared round/C4 state are not yet integrated. The lobby therefore keeps the online match-start control disabled until those game-loop features are connected.

Railway deployment steps and the room protocol are documented in [`server/README.md`](server/README.md).
