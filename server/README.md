# OUTPOST room and admin service

The Colyseus server handles online rooms. Its `/admin` endpoints provide server-verified admin sessions and PostgreSQL-backed self-account adjustments. The browser only reveals the admin entry after `adminforgame` is submitted in the profile name editor; that text is consumed and never saved as the name. The reveal code grants no server permission.

## Configure Railway

1. Add a PostgreSQL database to the Railway project and expose its `DATABASE_URL` to the room-server service.
2. Add these private variables to the room-server service. Do not add them to Vercel or commit them to the repository:

```text
ADMIN_PASSWORD=<set privately in Railway>
ADMIN_PASSWORD_SALT=<64 hexadecimal characters from randomBytes(32)>
ADMIN_SESSION_SECRET=<a different 64-character random hex value>
ADMIN_CLIENT_ORIGINS=https://your-game.vercel.app
PGSSL=false
```

Generate independent salt and session-key values with Node:

```sh
node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
```

Run it twice. For Vercel Preview URLs, add each approved origin as a comma-separated value in `ADMIN_CLIENT_ORIGINS`. Set `PGSSL=true` when the selected PostgreSQL connection requires TLS.

3. Set `VITE_ROOM_SERVER_URL` in the Vercel project to the room server's public HTTPS/WSS URL, then redeploy. The browser derives the HTTPS `/admin` API address from this public server URL.
4. Deploy the `server/` directory as the Railway service root. Run `npm install` and `npm start` there. The admin tables are created automatically on the first admin request. Online rooms and `/health` continue to work if the database or admin secrets are absent; admin endpoints then return `503` and no admin session is issued.

The admin password is held only in the Railway environment. Use HTTPS in production. Failed password checks are stored by hashed source address; five failures lock that address for 15 minutes. Successful sessions are HMAC-signed, kept in browser memory, and expire after 20 minutes. Credits, XP, levels, and a 20-entry audit history are written using PostgreSQL transactions.

Set the requested password directly in Railway's private `ADMIN_PASSWORD` variable; the password itself is intentionally absent from source files and the ZIP. A six-digit password is weak for a public service, so use a stronger value before opening the endpoint publicly. Never place it in a `VITE_` variable.

## Local development

Set the same environment variables in the server process (use a local PostgreSQL database and `ADMIN_CLIENT_ORIGINS=http://localhost:5173`), then run:

```sh
cd server
npm install
npm start
```

In the project root, set `VITE_ROOM_SERVER_URL=http://localhost:2567` and start Vite with `pnpm dev`.

## Room protocol

- Six-character case-insensitive room code, max 10 slots and 5 slots per team.
- The server assigns host status, checks team capacity, rejects non-host bot/kick/start operations, and chooses the next host if the current host leaves.
- Room presence, ready/team state, bot slots and match-start seed are broadcast from the server.
- The server throttles player-input messages to at most ~22 Hz, validates ranges and permits a short reconnection seat reservation.
- `node test/room.integration.js` exercises two WebSocket clients against a local server.

The existing Three.js combat loop is still client-simulated. The room service relays validated inputs and accepts host world snapshots, but hit validation, authoritative round/C4 simulation, and reconciliation of remote actors with the current bot simulation must be completed before treating online matches as competitive/cheat-resistant.
