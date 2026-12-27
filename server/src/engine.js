import { Ball, Match, Prediction } from './models.js';
import { nextDelivery, TEAMS } from './simulator.js';
import { points } from './scoring.js';
import { broadcast } from './hub.js';
import { commentate } from './ai.js';
import { config } from './config.js';

export const MATCH_ID = 'demo';
let last = null;
let timer = null;
let queue = Promise.resolve();

// One thing at a time: balls and predictions can never overlap.
export function exclusive(fn) {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}

export const lastBall = () => last;

async function settle(ball) {
  const where = { matchId: MATCH_ID, cycle: ball.cycle, innings: ball.innings };
  const overDone = ball.inningsEnd || (ball.isLegal && ball.after.legalBalls % 6 === 0);
  if (!overDone) return;
  const balls = await Ball.find({ ...where, over: ball.over }).select('totalRuns').lean();
  const runs = balls.reduce((sum, b) => sum + b.totalRuns, 0);
  const pending = await Prediction.find({ ...where, over: ball.over, status: 'pending' }).lean();
  if (pending.length) {
    await Prediction.bulkWrite(pending.map((p) => ({
      updateOne: {
        filter: { _id: p._id, status: 'pending' },
        update: { status: 'scored', points: points(p.bucket, runs) },
      },
    })));
  }
  if (ball.inningsEnd) {
    // Overs that will never be bowled
    await Prediction.updateMany({ ...where, over: { $gt: ball.over }, status: 'pending' }, { status: 'void' });
  }
}

export const trim = (keep = config.keepBalls) =>
  Ball.deleteMany({ matchId: MATCH_ID, seq: { $lte: (last?.seq || 0) - keep } });

export function nextBall() {
  return exclusive(async () => {
    const data = nextDelivery(last);
    let doc;
    try {
      doc = await Ball.create({ ...data, matchId: MATCH_ID, seq: (last?.seq || 0) + 1 });
    } catch (e) {
      // Another server is writing to the same database: catch up instead of staying stuck
      if (e.code === 11000) last = await Ball.findOne({ matchId: MATCH_ID }).sort({ seq: -1 }).lean();
      throw e;
    }
    last = doc.toObject();
    broadcast(MATCH_ID, { ...last, type: 'ball' });
    commentate(last); // not awaited: AI never delays the score
    await Match.updateOne({ _id: MATCH_ID }, { cycle: last.cycle, lastSeq: last.seq });
    await settle(last);
    if (last.inningsEnd) await trim();
    return last;
  });
}

export async function initEngine() {
  await Match.updateOne(
    { _id: MATCH_ID },
    { $setOnInsert: { teams: TEAMS.map((t) => t.name), status: 'live', cycle: 1, lastSeq: 0 } },
    { upsert: true },
  );
  last = await Ball.findOne({ matchId: MATCH_ID }).sort({ seq: -1 }).lean();
  if (last) await settle(last);
}

export function startSimulator(ms) {
  timer = setInterval(() => nextBall().catch((e) => console.error('Simulator:', e.message)), ms);
}
export async function stopSimulator() {
  clearInterval(timer);
  await queue;
}
