import { WebSocketServer } from 'ws';
import { Ball, Match } from './models.js';

const rooms = new Map(); // matchId -> Set of sockets

export function broadcast(matchId, message) {
  const text = JSON.stringify(message);
  for (const ws of rooms.get(matchId) || []) {
    if (ws.buffer) ws.buffer.push(message); // still replaying
    else if (ws.bufferedAmount > 1_000_000) ws.terminate(); // very slow client: it will replay
    else if (ws.readyState === ws.OPEN) ws.send(text);
  }
}

async function onConnection(ws, req) {
  ws.on('error', () => {});
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  try {
    const query = new URL(req.url, 'http://localhost').searchParams;
    const matchId = query.get('matchId') || '';
    // No `since` at all means "live only": do not replay the whole history
    const since = query.get('since');
    let lastSent = since === null ? null : Math.max(0, parseInt(since, 10) || 0);

    // Join first (and buffer), query second: no ball can slip between them.
    ws.buffer = [];
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);
    ws.on('close', () => rooms.get(matchId)?.delete(ws));

    if (!(await Match.exists({ _id: matchId }))) return ws.close(1008, 'Unknown match');

    if (lastSent === null) lastSent = (await Ball.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean())?.seq || 0;

    const send = (message) => {
      if (message.type === 'ball') {
        if (message.seq <= lastSent) return; // duplicate
        lastSent = message.seq;
      }
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };
    const missed = Ball.find({ matchId, seq: { $gt: lastSent } }).sort({ seq: 1 }).lean().cursor();
    for await (const ball of missed) send({ ...ball, type: 'ball' });
    ws.buffer.forEach(send);
    ws.buffer = null;
  } catch (e) {
    console.error('WebSocket:', e.message);
    ws.close(1011, 'Replay failed');
  }
}

export function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', onConnection);
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
