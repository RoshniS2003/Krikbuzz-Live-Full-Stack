// The real Gemini SDK is used, pointed at a fake local server. No key or internet needed.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mode = 'ok';
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    if (mode === 'down') return res.writeHead(500).end('{"error":{"code":500,"message":"down"}}');
    const prompt = JSON.parse(raw).contents[0].parts[0].text;
    const facts = JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1));
    const lines = facts.map((f) => ({ seq: f.seq, line: mode === 'invent' ? `${f.batter} now has 9999 runs!` : `Lovely contest between ${f.bowler} and ${f.batter}.` }));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(lines) }] } }] }));
  });
});

let mongo, ai, Ball;
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  Object.assign(process.env, {
    GEMINI_API_KEY: 'fake-key', GEMINI_MODEL: 'fake-model', NO_PROXY: '127.0.0.1',
    GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
  });
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('ai-test'));
  ({ Ball } = await import('../src/models.js'));
  ai = await import('../src/ai.js');
});
after(async () => {
  fake.close();
  await mongoose.disconnect();
  await mongo.stop();
});

const ball = (seq, striker) => Ball.create({
  matchId: 'demo', seq, bowler: 'Dev', striker, runsBat: 4, extras: { type: null, runs: 0 }, wicket: null,
  commentary: `Dev to ${striker}, FOUR!`,
});
async function run(seq, striker) {
  const b = await ball(seq, striker);
  ai.commentate(b.toObject());
  await ai.flush();
  return Ball.findOne({ seq }).lean();
}

test('AI line replaces the template', async () => {
  const b = await run(1, 'Arjun');
  assert.equal(b.commentarySource, 'ai');
  assert.match(b.commentary, /Lovely contest/);
});

test('invented numbers are rejected, template stays', async () => {
  mode = 'invent';
  const b = await run(2, 'Kabir');
  assert.equal(b.commentarySource, 'template');
  assert.equal(b.commentary, 'Dev to Kabir, FOUR!');
});

test('Gemini down: template stays', async () => {
  mode = 'down';
  const b = await run(3, 'Rohan');
  assert.equal(b.commentarySource, 'template');
  assert.equal(b.commentary, 'Dev to Rohan, FOUR!');
});
