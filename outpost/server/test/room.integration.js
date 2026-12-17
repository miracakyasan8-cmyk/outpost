import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';

const port = 2678;
const serverProcess = spawn(process.execPath, ['src/index.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
const waitFor = (room, type, timeout = 5000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), timeout);
  room.onMessage(type, value => { clearTimeout(timer); resolve(value); });
});
const waitForCount = (room, type, count, timeout = 5000) => new Promise((resolve, reject) => {
  const values = [];
  const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${count} ${type} messages`)), timeout);
  room.onMessage(type, value => { values.push(value); if (values.length === count) { clearTimeout(timer); resolve(values); } });
});

let hostRoom, guestRoom;
try {
  let healthy = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) { healthy = true; break; } } catch {}
    await delay(100);
  }
  assert.equal(healthy, true, 'Colyseus server starts and exposes a health endpoint');
  const host = new Client(`http://127.0.0.1:${port}`);
  const guest = new Client(`http://127.0.0.1:${port}`);
  hostRoom = await host.create('outpost', { code: 'TEST42', profile: { name: 'Host', team: 'T', avatar: 'raven', level: 12 } });
  hostRoom.onMessage('heartbeat', () => {});
  const hostLobby = waitFor(hostRoom, 'lobby');
  guestRoom = await guest.join('outpost', { code: 'TEST42', profile: { name: 'Guest', team: 'CT', avatar: 'aegis', level: 8 } });
  guestRoom.onMessage('heartbeat', () => {});
  const guestLobby = waitFor(guestRoom, 'lobby');
  const initial = await guestLobby;
  await hostLobby;
  assert.equal(initial.players.length, 2, 'both clients share one live room');
  assert.equal(initial.players.find(p => p.name === 'Host').isHost, true, 'creator receives host authority');

  // Force a transient socket loss; Colyseus should reclaim the same player seat.
  const reconnect = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for automatic room reconnection')), 5000);
    guestRoom.onReconnect.once(() => { clearTimeout(timeout); resolve(); });
  });
  guestRoom.reconnection.minUptime = 0;
  guestRoom.connection.close();
  await reconnect;
  const afterReconnect = await waitFor(guestRoom, 'lobby');
  assert.equal(afterReconnect.players.length, 2, 'temporary disconnect keeps the player in the same room');
  assert.equal(afterReconnect.players.find(p => p.name === 'Guest').connected, true, 'reconnected player is marked online');

  // Concurrent team changes are serialized by the room, preserving the 5-player cap.
  const updateHost = waitFor(hostRoom, 'lobby');
  const updateGuest = waitFor(guestRoom, 'lobby');
  hostRoom.send('team', { team: 'CT' });
  guestRoom.send('team', { team: 'T' });
  const [hostAfterMove, guestAfterMove] = await Promise.all([updateHost, updateGuest]);
  assert.ok(hostAfterMove.counts.T <= 5 && hostAfterMove.counts.CT <= 5);
  assert.deepEqual(hostAfterMove.counts, guestAfterMove.counts);

  // A non-host cannot fill bot slots or start a match.
  let hostLatest = hostAfterMove;
  let guestLatest = guestAfterMove;
  hostRoom.onMessage('lobby', value => { hostLatest = value; });
  guestRoom.onMessage('lobby', value => { guestLatest = value; });
  let guestStartObserved = false;
  guestRoom.onMessage('match:start', () => { guestStartObserved = true; });
  guestRoom.send('host:bots', { team: 'T', count: 4, difficulty: 'expert', style: 'tactical' });
  guestRoom.send('host:start', {});
  await delay(200);
  assert.equal(hostLatest.bots.length, 0, 'guest cannot mutate bot roster');
  assert.equal(guestStartObserved, false, 'guest cannot start match');

  // Fill both sides using the administrator and verify synchronized authoritative state.
  const fillA = waitForCount(hostRoom, 'lobby', 2);
  const fillC = waitForCount(guestRoom, 'lobby', 2);
  hostRoom.send('host:bots', { team: 'T', count: 4, difficulty: 'expert', style: 'aggressive' });
  hostRoom.send('host:bots', { team: 'CT', count: 4, difficulty: 'expert', style: 'tactical' });
  await fillA;
  const afterFill = await fillC;
  assert.deepEqual(afterFill[0].counts, { T: 5, CT: 1 });
  assert.deepEqual(afterFill[1].counts, { T: 5, CT: 5 });
  assert.equal(afterFill[1].bots.length, 8, 'host can add bots into available slots');
  const starts = [waitFor(hostRoom, 'match:start'), waitFor(guestRoom, 'match:start')];
  hostRoom.send('host:start', {});
  const [hostStart, guestStart] = await Promise.all(starts);
  assert.equal(hostStart.seed, guestStart.seed, 'all clients receive one start signal');

  const inputReceived = waitFor(guestRoom, 'input');
  hostRoom.onMessage('world', () => {});
  hostRoom.onMessage('host:changed', () => {});
  guestRoom.onMessage('host:changed', () => {});
  hostRoom.send('input', { seq: 7, moveX: 1.5, moveZ: -1, yaw: 99, pitch: 0.2, fire: true });
  const input = await inputReceived;
  assert.equal(input.moveX, 1);
  assert.ok(Math.abs(input.yaw) <= Math.PI * 8);
  const worldReceived = waitFor(guestRoom, 'world');
  hostRoom.send('world', { round: 2, state: 'live', scoreT: 1, scoreCT: 0, players: [{ id: hostRoom.sessionId, team: 'T', x: 999, y: 0, z: 1, yaw: 0, hp: 100, alive: true }] });
  const world = await worldReceived;
  assert.equal(world.players[0].x, 60, 'host snapshots are range-sanitized before relay');
  const hostTransfer = waitFor(guestRoom, 'host:changed');
  await hostRoom.leave();
  hostRoom = null;
  assert.equal((await hostTransfer).playerId, guestRoom.sessionId, 'admin authority transfers after host leaves');

  // Capacity and even 5/5 team limits with real clients.
  const capHost = await new Client(`http://127.0.0.1:${port}`).create('outpost', { code: 'FULL23', profile: { name: 'CapHost', team: 'T' } });
  const capRooms = [];
  let capacityLobby;
  capHost.onMessage('lobby', value => { capacityLobby = value; });
  for (let i = 1; i < 10; i++) {
    const playerClient = new Client(`http://127.0.0.1:${port}`);
    const room = await playerClient.join('outpost', { code: 'FULL23', profile: { name: `P${i}`, team: i % 2 ? 'T' : 'CT' } });
    room.onMessage('lobby', () => {});
    room.onMessage('host:changed', () => {});
    capRooms.push(room);
  }
  await delay(100);
  assert.equal(capacityLobby.players.length, 10);
  assert.deepEqual(capacityLobby.counts, { T: 5, CT: 5 });
  await assert.rejects(new Client(`http://127.0.0.1:${port}`).join('outpost', { code: 'FULL23', profile: { name: 'P11', team: 'T' } }));
  await Promise.all([capHost.leave(), ...capRooms.map(room => room.leave())]);
  console.log('Colyseus room integration passed: code join, shared roster, concurrent teams, host permission, bot setup, synchronized start.');
} finally {
  await hostRoom?.leave();
  await guestRoom?.leave();
  serverProcess.kill();
}
