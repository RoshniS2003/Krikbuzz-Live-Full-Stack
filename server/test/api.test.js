import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import WebSocket from 'ws';
import jwt from 'jsonwebtoken';

// Tests always use a throwaway database and no AI
Object.assign(process.env, {
  GEMINI_API_KEY: '', MONGODB_URI: '', ADMIN_EMAIL: 'admin@test.com', ADMIN_PASSWORD: 'admin-test-pass',
});

let mongo, server, wss, base, wsBase, token, adminToken, engine;

const call = async (path, body, auth) => {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const balls = (n) => [...Array(n)].reduce((p) => p.then(() => engine.nextBall()), Promise.resolve());

function listen(since) {
  const ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
  const seqs = [];
  const delays = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type !== 'ball') return;
    seqs.push(m.seq);
    delays.push(Date.now() - Date.parse(m.createdAt));
  });
  return { ws, seqs, delays, open: new Promise((r) => ws.once('open', r)) };
}
const until = async (check) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(check(), 'timed out');
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('test'));
  const { models } = await import('../src/models.js');
  await Promise.all(Object.values(models).map((m) => m.init()));
  const { seedAdmin } = await import('../src/auth.js');
  engine = await import('../src/engine.js');
  const { createApp } = await import('../src/app.js');
  const { attachHub } = await import('../src/hub.js');
  await seedAdmin();
  await engine.initEngine();
  server = http.createServer(createApp());
  wss = attachHub(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  wsBase = base.replace('http', 'ws');
});

after(async () => {
  wss.clients.forEach((c) => c.terminate());
  wss.close();
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

test('health, signup, login and roles', async () => {
  assert.deepEqual((await call('/api/health')).body, { status: 'ok' });
  const user = { email: 'fan@test.com', password: 'password123', name: 'Priya', role: 'admin' };
  const made = await call('/api/auth/signup', user);
  assert.equal(made.body.user.role, 'fan');
  token = made.body.token;
  assert.equal((await call('/api/auth/signup', user)).status, 409);
  assert.equal((await call('/api/auth/login', { email: user.email, password: 'wrong-pass' })).status, 401);
  assert.equal((await call('/api/auth/login', { email: { $ne: null }, password: 'x' })).status, 400);
  adminToken = (await call('/api/auth/login', { email: 'admin@test.com', password: 'admin-test-pass' })).body.token;
  assert.equal((await call('/api/matches/demo/simulate', {}, undefined)).status, 401);
  assert.equal((await call('/api/matches/demo/simulate', {}, token)).status, 403);
  assert.equal((await call('/api/matches/demo/simulate', {}, adminToken)).status, 200);
});

test('predictions: lock, duplicate, scoring, leaderboard', async () => {
  const send = (over) => call('/api/matches/demo/predictions', { innings: 1, over, bucket: '6-10' }, token);
  const current = engine.lastBall().over;
  assert.equal((await send(current)).status, 409);
  const both = await Promise.all([send(current + 1), send(current + 1)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  while (engine.lastBall().over <= current + 1) await engine.nextBall();
  const board = (await call('/api/matches/demo/leaderboard')).body.leaderboard;
  assert.equal(board.length, 1);
  assert.ok([10, 3].includes(board[0].points));
});

test('50 clients, reconnect replay, no gaps, under one second', async () => {
  const start = engine.lastBall().seq;
  const clients = [...Array(50)].map(() => listen(start));
  await Promise.all(clients.map((c) => c.open));
  await balls(10);
  await until(() => clients.every((c) => c.seqs.length === 10));
  const expected = [...Array(10)].map((_, i) => start + 1 + i);
  clients.forEach((c) => assert.deepEqual(c.seqs, expected));
  const worst = Math.max(...clients.flatMap((c) => c.delays));
  console.log(`Worst delivery delay on this machine: ${worst} ms`);
  assert.ok(worst < 1000);
  clients.forEach((c) => c.ws.close());

  await balls(3); // missed while disconnected
  const back = listen(start + 10);
  const live = balls(5); // new balls during replay
  await live;
  await until(() => back.seqs.length === 8);
  assert.deepEqual(back.seqs, [...Array(8)].map((_, i) => start + 11 + i));
  back.ws.close();

  const rest = await call(`/api/matches/demo/balls?since=${start + 15}`);
  assert.deepEqual(rest.body.balls.map((b) => b.seq), [start + 16, start + 17, start + 18]);
});

test('chat: 422 for abuse, 429 after five', async () => {
  const say = (text) => call('/api/matches/demo/chat', { text }, token);
  assert.equal((await say('you idiot')).status, 422);
  for (let i = 0; i < 4; i++) assert.equal((await say(`Great shot ${i}`)).status, 201);
  assert.equal((await say('one more')).status, 429);
  assert.equal((await call('/api/matches/demo/chat')).body.messages.length, 4);
});

test('Ask the Match answers from data and refuses the rest', async () => {
  const ask = async (question) => (await call('/api/matches/demo/ask', { question }, token)).body.answer;
  const { after: s } = engine.lastBall();
  assert.match(await ask('What is the score?'), new RegExp(`${s.runs}/${s.wickets}`));
  assert.match(await ask('Who will win?'), /can't answer/);
  assert.match(await ask("What is Arjun's career average?"), /can't answer/);
});

test('admin and fan permissions', async () => {
  const me = async (t) => (await call('/api/auth/me', undefined, t)).body.user.role;
  assert.equal(await me(token), 'fan');
  assert.equal(await me(adminToken), 'admin');
  const forged = jwt.sign({ id: '000000000000000000000000', role: 'admin' }, 'wrong-secret');
  assert.equal((await call('/api/matches/demo/simulate', {}, forged)).status, 401);
});

test('leaderboard adds points and ranks fans', async () => {
  const { User, Prediction } = await import('../src/models.js');
  await Prediction.deleteMany({});
  const [a, b] = await User.create([
    { email: 'a@test.com', name: 'Asha', passwordHash: 'x' }, { email: 'b@test.com', name: 'Bala', passwordHash: 'x' },
  ]);
  const row = (userId, over, points, status = 'scored') => ({ userId, matchId: 'demo', cycle: 9, innings: 1, over, bucket: '0-5', status, points });
  await Prediction.create([row(a._id, 0, 3), row(a._id, 1, 3), row(b._id, 0, 10), row(b._id, 1, 0), row(a._id, 2, 10, 'pending')]);
  const { leaderboard } = (await call('/api/matches/demo/leaderboard')).body;
  assert.deepEqual(leaderboard.map((r) => [r.rank, r.name, r.points]), [[1, 'Bala', 10], [2, 'Asha', 6]]);
});

test('each scored prediction matches the runs of that over', async () => {
  const { Ball } = await import('../src/models.js');
  const { points } = await import('../src/scoring.js');
  const open = engine.lastBall().over + 1;
  await call('/api/matches/demo/predictions', { innings: 1, over: open, bucket: '11+' }, token);
  while (engine.lastBall().over <= open) await engine.nextBall();
  const mine = (await call('/api/matches/demo/predictions', undefined, token)).body.predictions;
  const p = mine.find((x) => x.over === open);
  const over = await Ball.find({ cycle: p.cycle, innings: 1, over: open });
  assert.equal(p.status, 'scored');
  assert.equal(p.points, points('11+', over.reduce((s, b) => s + b.totalRuns, 0)));
});

test('data is still there after the server restarts', async () => {
  const before = engine.lastBall().seq;
  await engine.initEngine(); // reload state from the database, as at startup
  assert.equal(engine.lastBall().seq, before);
  assert.equal((await engine.nextBall()).seq, before + 1);
});

test('website-less WebSocket with no since gets live balls only', async () => {
  const ws = new WebSocket(`${wsBase}/ws?matchId=demo`);
  const seqs = [];
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.type === 'ball') seqs.push(m.seq); });
  await new Promise((r) => ws.once('open', r));
  await new Promise((r) => setTimeout(r, 200));
  const ball = await engine.nextBall();
  await until(() => seqs.length === 1);
  assert.deepEqual(seqs, [ball.seq]);
  ws.close();
});

test('old balls are trimmed, newest are kept', async () => {
  const { Ball } = await import('../src/models.js');
  await engine.trim(20);
  assert.equal(await Ball.countDocuments(), 20);
  assert.ok(await Ball.exists({ seq: engine.lastBall().seq }));
});
