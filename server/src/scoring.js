export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

export function points(predicted, runs) {
  const gap = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

export const overs = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const runRate = (runs, legalBalls) => (legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0);

// The only over fans may predict: the next one that has not started.
export function openOver(last) {
  if (!last) return { cycle: 1, innings: 1, over: 0 };
  // over index 19 is the 20th and last over, so there is no over after it
  if (!last.inningsEnd && last.over < 19) return { cycle: last.cycle, innings: last.innings, over: last.over + 1 };
  return last.innings === 1
    ? { cycle: last.cycle, innings: 2, over: 0 }
    : { cycle: last.cycle + 1, innings: 1, over: 0 };
}
