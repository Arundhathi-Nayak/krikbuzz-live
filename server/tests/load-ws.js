import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
const WS_URL = BASE.replace(/^http/, 'ws') + '/ws?matchId=demo&since=999999';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123';
const CLIENTS = 50;

async function main() {
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  }).then((r) => r.json());

  if (!login.token) throw new Error('Admin login failed');

  const sockets = [];
  await Promise.all(
    Array.from({ length: CLIENTS }, () => new Promise((resolve, reject) => {
      const ws = new WebSocket(WS_URL);
      ws.on('open', () => resolve(ws));
      ws.on('error', reject);
      sockets.push(ws);
    }))
  );

  const startedAt = Date.now();
  const received = new Map();
  let targetSeq = null;

  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout: only ${received.size}/${CLIENTS} received`)), 5000);
    sockets.forEach((ws, idx) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && (targetSeq === null || msg.seq === targetSeq)) {
          received.set(idx, Date.now() - startedAt);
          if (received.size === CLIENTS) { clearTimeout(timer); resolve(); }
        }
      });
    });
  });

  const sim = await fetch(`${BASE}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
    body: JSON.stringify({ runs: 4 }),
  }).then((r) => r.json());
  targetSeq = sim.ball.seq;

  await done;
  const maxMs = Math.max(...received.values());
  console.log(`PASS: ${CLIENTS}/${CLIENTS} clients received seq #${targetSeq} (max latency ${maxMs} ms)`);
  sockets.forEach((ws) => ws.close());
}

main().catch((err) => { console.error(err); process.exit(1); });