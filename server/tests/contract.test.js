import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/index.js';
import { initSchemaAndSeed } from '../src/db/schema.js';
import { createRepository } from '../src/db/repository.js';
import { createPubSub } from '../src/ws/pubsub.js';
import { createWebSocketHub } from '../src/ws/hub.js';
import { createMatchSimulator } from '../src/engine/simulator.js';
import { createApp } from '../src/app.js';

async function startTestServer() {
  const config = loadConfig({
    dbClient: 'sqlite',
    sqlitePath: ':memory:',
    simulatorEnabled: false,
    geminiApiKey: '',
    groqApiKey: '',
    openrouterApiKey: '',
  });
  const db = await createDatabase(config);
  await initSchemaAndSeed(db, config);
  const repo = createRepository(db);
  const pubsub = await createPubSub(config);
  const simulator = createMatchSimulator({ repo, pubsub, config });
  const app = createApp({ config, repo, pubsub, simulator });
  const server = http.createServer(app);
  const hub = createWebSocketHub({ server, repo, pubsub });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    config,
    close: async () => {
      hub.close();
      await pubsub.close();
      await db.close();
      await new Promise((r) => server.close(r));
    },
  };
}

test('full required API + RBAC + replay + predictions + chat moderation contract', async () => {
  const s = await startTestServer();
  try {
    // Health
    const health = await fetch(`${s.baseUrl}/api/health`).then((r) => r.json());
    assert.deepEqual(health, { status: 'ok' });

    // Signup (fan) & Login (admin)
    const fanRes = await fetch(`${s.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@test.com', password: 'Password1', name: 'Fan One', role: 'admin' }),
    });
    assert.equal(fanRes.status, 201);
    const fan = await fanRes.json();
    assert.equal(fan.user.role, 'fan'); // privilege escalation blocked

    const admin = await fetch(`${s.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: s.config.adminEmail, password: s.config.adminPassword }),
    }).then((r) => r.json());
    assert.equal(admin.user.role, 'admin');

    // RBAC on /simulate
    const anonSim = await fetch(`${s.baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
    assert.equal(anonSim.status, 401);
    const fanSim = await fetch(`${s.baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fan.token}` },
    });
    assert.equal(fanSim.status, 403);

    // Prediction before over 1 starts + duplicate blocked
    const pred1 = await fetch(`${s.baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(pred1.status, 201);
    const predDup = await fetch(`${s.baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
    });
    assert.equal(predDup.status, 409);

    // Admin simulates 6 balls to complete over 1
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${s.baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ runs: i === 0 ? 4 : 1 }),
      });
      assert.equal(r.status, 201);
    }

    // Prediction for started over is locked
    const predLocked = await fetch(`${s.baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(predLocked.status, 409);

    // Leaderboard scored (actual runs = 4+1+1+1+1+1 = 9 -> '6-10' exact = 10 pts)
    const lb = await fetch(`${s.baseUrl}/api/matches/demo/leaderboard`).then((r) => r.json());
    assert.equal(lb.leaderboard[0].points, 10);

    // Replay REST
    const missed = await fetch(`${s.baseUrl}/api/matches/demo/balls?since=3`).then((r) => r.json());
    assert.deepEqual(missed.balls.map((b) => b.seq), [4, 5, 6]);

    // Replay WebSocket
    const wsBalls = await new Promise((resolve, reject) => {
      const received = [];
      const ws = new WebSocket(`${s.wsUrl}?matchId=demo&since=4`);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') received.push(msg.seq);
        if (received.length === 2) { ws.close(); resolve(received); }
      });
      ws.on('error', reject);
    });
    assert.deepEqual(wsBalls, [5, 6]);

    // Chat moderation (422) & rate limit (429)
    const abuse = await fetch(`${s.baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
      body: JSON.stringify({ text: 'you are an idiot' }),
    });
    assert.equal(abuse.status, 422);

    let lastStatus = 200;
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${s.baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
        body: JSON.stringify({ text: `Go team ${i}!` }),
      });
      lastStatus = r.status;
    }
    assert.equal(lastStatus, 429);

    // Ask the match
    const ask = await fetch(`${s.baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is the score?' }),
    }).then((r) => r.json());
    assert.match(ask.answer, /9\/0/);
  } finally {
    await s.close();
  }
});