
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

export function exclusive(fn) {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}

export const lastBall = () => last;

async function settle(ball) {
  const where = {
    matchId: MATCH_ID,
    cycle: ball.cycle,
    innings: ball.innings,
  };

  const overDone =
    ball.inningsEnd ||
    (ball.isLegal && ball.after.legalBalls % 6 === 0);

  if (!overDone) return;

  const balls = await Ball.find({
    ...where,
    over: ball.over,
  }).select('totalRuns').lean();

  const runs = balls.reduce((sum, b) => sum + b.totalRuns, 0);

  const pending = await Prediction.find({
    ...where,
    over: ball.over,
    status: 'pending',
  }).lean();

  if (pending.length) {
    await Prediction.bulkWrite(
      pending.map((p) => ({
        updateOne: {
          filter: { _id: p._id, status: 'pending' },
          update: {
            status: 'scored',
            points: points(p.bucket, runs),
          },
        },
      }))
    );
  }

  if (ball.inningsEnd) {
    await Prediction.updateMany(
      {
        ...where,
        over: { $gt: ball.over },
        status: 'pending',
      },
      { $set: { status: 'void' } }
    );
  }
}

export const trim = (keep = config.keepBalls) =>
  Ball.deleteMany({
    matchId: MATCH_ID,
    seq: { $lte: (last?.seq || 0) - keep },
  });

export function nextBall() {
  return exclusive(async () => {
    // Read the actual latest sequence from MongoDB.
    const latest = await Ball.findOne({ matchId: MATCH_ID })
      .sort({ seq: -1 })
      .lean();

    const latestSeq = latest?.seq || 0;

    // Recover state if memory is behind database.
    if (!last || latestSeq > (last.seq || 0)) {
      last = latest;
    }

    const data = nextDelivery(last);

    const doc = await Ball.create({
      ...data,
      matchId: MATCH_ID,
      seq: latestSeq + 1,
    });

    last = doc.toObject();

    broadcast(MATCH_ID, { ...last, type: 'ball' });

    commentate(last);

    await Match.updateOne(
      { _id: MATCH_ID },
      {
        $set: {
          cycle: last.cycle,
          lastSeq: last.seq,
        },
      }
    );

    await settle(last);

    if (last.inningsEnd) await trim();

    return last;
  });
}

export async function initEngine() {
  await Match.updateOne(
    { _id: MATCH_ID },
    {
      $setOnInsert: {
        teams: TEAMS.map((t) => t.name),
        status: 'live',
        cycle: 1,
        lastSeq: 0,
      },
    },
    { upsert: true }
  );

  last = await Ball.findOne({ matchId: MATCH_ID })
    .sort({ seq: -1 })
    .lean();

  const latestSeq = last?.seq || 0;

  await Match.updateOne(
    { _id: MATCH_ID },
    { $max: { lastSeq: latestSeq } }
  );

  if (last) await settle(last);

  console.log(`Engine initialized. Latest sequence: ${latestSeq}`);
}

export function startSimulator(ms) {
  if (timer) clearInterval(timer);

  timer = setInterval(() => {
    nextBall().catch((e) => {
      console.error('Simulator:', e.message);
    });
  }, ms);
}

export async function stopSimulator() {
  clearInterval(timer);
  timer = null;
  await queue;
}
