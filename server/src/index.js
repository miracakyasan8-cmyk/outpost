import { defineRoom, defineServer } from '@colyseus/core';
import { OutpostRoom } from './rooms/OutpostRoom.js';
import { registerAdminApi } from './adminApi.js';

const gameServer = defineServer({
  rooms: { outpost: defineRoom(OutpostRoom).filterBy(['code']) },
  express: app => {
    app.set('trust proxy', 1);
    app.get('/health', (_request, response) => response.json({ ok: true, service: 'outpost-realtime' }));
    registerAdminApi(app);
  },
});
const port = Number(process.env.PORT || 2567);
await gameServer.listen(port);
console.info(`Outpost realtime server listening on ${port}`);
