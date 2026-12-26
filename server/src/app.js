import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { Ball, Match, Prediction, ChatMessage } from './models.js';
import { signup, login, requireAuth, requireAdmin, publicUser } from './auth.js';
import { exclusive, lastBall, nextBall } from './engine.js';
import { BUCKETS, openOver, overs, runRate } from './scoring.js';
import { broadcast } from './hub.js';
import { moderate, aiEnabled } from './ai.js';
import { answer } from './ask.js';

// Sliding window: `max` requests per `ms` for each key
export function limiter(max, ms) {
  const seen = new Map();
  return (key, now = Date.now()) => {
    const times = (seen.get(key) || []).filter((t) => now - t < ms);
    const ok = times.length < max;
    if (ok) times.push(now);
    seen.set(key, times);
    return ok;
  };
}

export function createApp() {
  const app = express();
  const allowChat = limiter(5, 10_000);
  const allowAsk = limiter(10, 60_000);
  const allowAuth = limiter(100, 60_000);
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1); // real client IP behind Render
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  const authGuard = (req, res, next) =>
    (allowAuth(req.ip) ? next() : res.status(429).json({ error: 'Too many attempts, wait a minute' }));
  app.post('/api/auth/signup', authGuard, signup);
  app.post('/api/auth/login', authGuard, login);
  app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  app.get('/api/matches', async (req, res) => {
    const matches = await Match.find().lean();
    const last = lastBall();
    res.json({
      matches: matches.map((m) => ({
        id: m._id, teams: m.teams, status: m.status, lastSeq: last?.seq || 0,
        battingTeam: last?.battingTeam || m.teams[0], innings: last?.innings || 1,
        runs: last?.after.runs || 0, wickets: last?.after.wickets || 0,
        overs: overs(last?.after.legalBalls || 0),
        runRate: runRate(last?.after.runs || 0, last?.after.legalBalls || 0),
        target: last?.after.target ?? null, openOver: openOver(last), aiEnabled,
      })),
    });
  });

  const match = express.Router({ mergeParams: true });
  app.use('/api/matches/:id', async (req, res, next) => {
    if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found' });
    next();
  }, match);

  match.get('/balls', async (req, res) => {
    const since = req.query.since === undefined ? 0 : Number(req.query.since);
    if (!Number.isInteger(since) || since < 0) return res.status(400).json({ error: 'since must be a whole number' });
    // Streamed so that a large history does not have to fit in memory
    res.type('json').write('{"balls":[');
    let comma = '';
    for await (const b of Ball.find({ matchId: req.params.id, seq: { $gt: since } }).sort({ seq: 1 }).lean().cursor()) {
      res.write(comma + JSON.stringify(b));
      comma = ',';
    }
    res.end(']}');
  });

  // Extra endpoint: a fan's own recent predictions, so they survive a page refresh
  match.get('/predictions', requireAuth, async (req, res) => {
    const list = await Prediction.find({ userId: req.user._id, matchId: req.params.id }).sort({ createdAt: -1 }).limit(8).lean();
    res.json({
      predictions: list.map((p) => ({ id: String(p._id), cycle: p.cycle, innings: p.innings, over: p.over, bucket: p.bucket, status: p.status, points: p.points })),
    });
  });

  match.post('/predictions', requireAuth, async (req, res) => {
    const { innings, over, bucket } = req.body || {};
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 0 || over > 19 || !BUCKETS.includes(bucket)) {
      return res.status(400).json({ error: 'Invalid innings, over or bucket' });
    }
    // Runs in the same queue as balls, so an over cannot start while we save
    const result = await exclusive(async () => {
      const open = openOver(lastBall());
      if (innings !== open.innings || over !== open.over) {
        return { status: 409, body: { error: 'Only the next over that has not started can be predicted', openOver: open } };
      }
      try {
        const p = await Prediction.create({ userId: req.user._id, matchId: req.params.id, ...open, bucket });
        return { status: 201, body: { prediction: p } };
      } catch (e) {
        if (e.code === 11000) return { status: 409, body: { error: 'You already predicted this over' } };
        throw e;
      }
    });
    res.status(result.status).json(result.body);
  });

  match.get('/leaderboard', async (req, res) => {
    const rows = await Prediction.aggregate([
      { $match: { matchId: req.params.id, status: 'scored' } },
      { $group: { _id: '$userId', points: { $sum: '$points' }, predictions: { $sum: 1 } } },
      { $sort: { points: -1, predictions: 1, _id: 1 } },
      { $limit: 20 },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } },
    ]);
    res.json({ leaderboard: rows.map((r, i) => ({ rank: i + 1, name: r.u[0]?.name || 'Fan', points: r.points, predictions: r.predictions })) });
  });

  const chatView = (m) => ({ id: String(m._id), name: m.name, text: m.text, createdAt: m.createdAt });
  match.get('/chat', async (req, res) => {
    const messages = await ChatMessage.find({ matchId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ messages: messages.reverse().map(chatView) });
  });

  match.post('/chat', requireAuth, async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 300) return res.status(400).json({ error: 'Message must be 1 to 300 characters' });
    if (!allowChat(String(req.user._id))) return res.status(429).json({ error: 'Maximum 5 messages in 10 seconds' });
    const verdict = await moderate(text);
    if (verdict.abusive) return res.status(422).json({ error: 'Message blocked: abusive content' });
    const saved = await ChatMessage.create({ userId: req.user._id, matchId: req.params.id, name: req.user.name, text, moderationStatus: verdict.status });
    const message = chatView(saved);
    broadcast(req.params.id, { type: 'chat', message });
    res.status(201).json({ message });
  });

  match.post('/ask', requireAuth, async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 200) return res.status(400).json({ error: 'Question must be 1 to 200 characters' });
    if (!allowAsk(String(req.user._id))) return res.status(429).json({ error: 'Too many questions, wait a minute' });
    res.json({ answer: await answer(req.params.id, question) });
  });

  match.post('/simulate', requireAuth, requireAdmin, async (req, res) => res.json({ ball: await nextBall() }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  // After `npm run build`, the same server also serves the website (one URL for page, API and WebSocket)
  app.use(express.static(fileURLToPath(new URL('../../client/dist', import.meta.url))));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error(err);
    if (res.headersSent) return res.end();
    res.status(err.status || 500).json({ error: 'Something went wrong' });
  });
  return app;
}
