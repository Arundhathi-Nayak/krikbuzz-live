import { WebSocketServer } from 'ws';

export function createWebSocketHub({ server, repo, pubsub }) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map(); // matchId -> { unsub, clients: Set }

  function ensureRoom(matchId) {
    if (rooms.has(matchId)) return rooms.get(matchId);
    const clients = new Set();
    const unsub = pubsub.subscribe(matchId, (event) => {
      const frame = JSON.stringify(event);
      for (const client of clients) {
        if (client.ws.readyState !== 1) continue;
        if (client.replaying) {
          client.buffer.push(event);
          continue;
        }
        if (event.type === 'ball') {
          if (event.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = event.seq;
        }
        client.ws.send(frame);
      }
    });
    const room = { unsub, clients };
    rooms.set(matchId, room);
    return room;
  }

  function removeClient(matchId, client) {
    const room = rooms.get(matchId);
    if (!room) return;
    room.clients.delete(client);
    if (room.clients.size === 0) {
      room.unsub();
      rooms.delete(matchId);
    }
  }

  server.on('upgrade', (req, socket, head) => {
   console.log('[ws] Upgrade request:', req.url);
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        console.log('[ws] Invalid path:', url.pathname);
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        console.log('[ws] Client upgraded successfully');
        wss.emit('connection', ws, url);
      });
    } catch {
        console.error('[ws] Upgrade failed:', err);
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, url) => {
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceRaw = Number(url.searchParams.get('since') ?? 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
      console.log('[ws] Client connected:', url.href);
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const client = {
      ws,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };
    const room = ensureRoom(matchId);
    room.clients.add(client);

    ws.on('close', () => removeClient(matchId, client));
    ws.on('error', () => removeClient(matchId, client));

    try {
      // 1. Read every missed ball since `since` in strict seq order
      const missed = await repo.getBallsSince(matchId, since);
      if (ws.readyState !== 1) return;

      for (const ball of missed) {
        if (ball.seq <= client.lastSentSeq) continue;
        ws.send(JSON.stringify({ ...ball, type: 'ball' }));
        client.lastSentSeq = ball.seq;
      }

      // 2. Flush live events that arrived during replay, ordered & deduped by seq
      const queued = client.buffer.splice(0, client.buffer.length);
      queued.sort((a, b) => {
        if (a.type === 'ball' && b.type === 'ball') return a.seq - b.seq;
        return 0;
      });
      for (const event of queued) {
        if (event.type === 'ball') {
          if (event.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = event.seq;
        }
        if (ws.readyState === 1) ws.send(JSON.stringify(event));
      }
      client.replaying = false;
    } catch (err) {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'error', error: err.message || 'Replay failed' }));
      }
      ws.close();
    }
  });

  // Heartbeat to prune stale sockets
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25000);

  return {
    getStats() {
      let totalClients = 0;
      for (const r of rooms.values()) totalClients += r.clients.size;
      return { rooms: rooms.size, clients: totalClients, pubsubMode: pubsub.mode };
    },
    close() {
      clearInterval(heartbeat);
      for (const r of rooms.values()) r.unsub();
      rooms.clear();
      wss.close();
    },
  };
}