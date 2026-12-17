import { defineRoom, defineServer } from '@colyseus/core';
import { OutpostRoom } from './rooms/OutpostRoom.js';

const gameServer = defineServer({
  rooms: { outpost: defineRoom(OutpostRoom).filterBy(['code']) },
  express: app => app.get('/health', (_request, response) => response.json({ ok: true, service: 'outpost-realtime' })),
});
const port = Number(process.env.PORT || 2567);
await gameServer.listen(port);
console.info(`Outpost realtime server listening on ${port}`);
