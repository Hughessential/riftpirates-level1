import { WebSocketServer, WebSocket } from 'ws';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { HZ, PORT, MAX_BYTES, VERSION, localAddress, only, record } from '../shared/protocol.js';
import { Room, check } from './Room.js';

function allowed(req, lan) {
  if (!localAddress(req.socket.remoteAddress, lan)) return false;
  try {
    const destination = new URL('http://' + req.headers.host);
    if (!localAddress(destination.hostname, lan)) return false;
    // Browser origins must be local too. Native test clients omit Origin.
    if (!req.headers.origin) return true;
    const origin = new URL(req.headers.origin);
    return origin.protocol === 'http:' && localAddress(origin.hostname, lan);
  } catch {
    return false;
  }
}

export async function startServer({ port = PORT, lan = false } = {}) {
  const rooms = new Map();
  const host = lan ? '0.0.0.0' : '127.0.0.1';
  const server = new WebSocketServer({
    port,
    host,
    maxPayload: MAX_BYTES,
    perMessageDeflate: false,
    verifyClient: ({ req }) => server.clients.size < 64 && allowed(req, lan),
  });
  await once(server, 'listening');

  function enter(peer, data) {
    check(data.version === VERSION, 'Game versions differ');
    let room;
    if (data.type === 'host') {
      check(only(data, ['type', 'version', 'player', 'config', 'bots']));
      check(rooms.size < 12, 'Server full');
      let code;
      do code = randomBytes(4).toString('hex').toUpperCase();
      while (rooms.has(code));
      room = new Room(code, data.config, data.bots);
      room.join(peer, data);
      rooms.set(code, room);
    } else {
      check(
        (data.type === 'resume' && only(data, ['type', 'version', 'room', 'id', 'token'])) ||
          (data.type === 'join' && only(data, ['type', 'version', 'room', 'player'])),
      );
      room = rooms.get(data.room);
      check(room, 'Room not found');
      room.join(peer, data);
    }
  }

  server.on('connection', (socket) => {
    const peer = {
      retire() {
        this.room = this.seat = null;
        socket.terminate();
      },
      write(raw) {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 1_048_576) socket.terminate();
        else socket.send(raw);
      },
      send(data) {
        this.write(JSON.stringify(data));
      },
    };
    let tokens = 140,
      updated = performance.now(),
      controls = 24,
      strikes = 0;
    const deadline = setTimeout(() => {
      if (!peer.room) socket.terminate();
    }, 5000);
    socket.pongAt = updated;
    socket.on('pong', () => {
      socket.pongAt = performance.now();
    });
    socket.on('error', () => socket.terminate());
    socket.on('message', (buffer, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      tokens = Math.min(140, tokens + (now - updated) * 0.1) - 1;
      controls = Math.min(24, controls + (now - updated) * 0.018);
      updated = now;
      if (tokens < 0 || binary) return socket.close(1008, 'Invalid traffic');
      try {
        let data;
        try {
          data = JSON.parse(buffer.toString());
        } catch {
          check(false);
        }
        check(record(data));
        if (data.type !== 'input') check(--controls >= 0, 'Slow down');
        if (!peer.room) return enter(peer, data);
        if (data.type === 'ping' && only(data, ['type', 't']) && Number.isFinite(data.t)) {
          return peer.send({ type: 'pong', t: data.t });
        }
        if (data.type === 'leave' && only(data, ['type'])) {
          peer.room.drop(peer.seat, true);
          peer.room = null;
          return socket.close(1000);
        }
        peer.room.message(peer.seat, data);
      } catch (e) {
        const fatal = !peer.room || ++strikes >= 5;
        peer.send({ type: 'error', message: e.message, fatal });
        if (fatal) socket.close(1008);
      }
    });
    socket.on('close', () => {
      clearTimeout(deadline);
      peer.room?.drop(peer.seat, false);
    });
  });

  let previous = performance.now(),
    accumulated = 0;
  let sampledAt = previous,
    steps = 0,
    tickRate = null;
  const clock = setInterval(() => {
    const now = performance.now();
    accumulated += Math.min(250, now - previous);
    previous = now;
    while (accumulated >= 1000 / HZ) {
      for (const [key, room] of rooms) {
        room.tick(now, tickRate);
        if (!room.seats.size) rooms.delete(key);
      }
      accumulated -= 1000 / HZ;
      steps++;
    }
    if (now - sampledAt >= 1000) {
      tickRate = Math.round((steps * 1000) / (now - sampledAt));
      sampledAt = now;
      steps = 0;
    }
  }, 5);
  const heartbeat = setInterval(() => {
    for (const socket of server.clients) {
      if (performance.now() - socket.pongAt > 6500) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) socket.ping();
    }
  }, 3000);
  return {
    port: server.address().port,
    close() {
      clearInterval(clock);
      clearInterval(heartbeat);
      for (const socket of server.clients) socket.terminate();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lan = process.argv.includes('--lan');
  const game = await startServer({ lan });
  console.log('The Crucible • ' + (lan ? 'trusted private LAN' : 'loopback only') + ' • port ' + game.port);
  process.once('SIGINT', () => game.close());
  process.once('SIGTERM', () => game.close());
}
