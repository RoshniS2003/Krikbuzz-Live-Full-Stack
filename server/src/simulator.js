export const TEAMS = [
  { name: 'Raipur Rockets', players: ['Arjun', 'Kabir', 'Rohan', 'Vivek', 'Sameer', 'Nikhil', 'Harsh', 'Tarun', 'Pranav', 'Imran', 'Yash'] },
  { name: 'Bhilai Blazers', players: ['Dev', 'Manish', 'Aditya', 'Farhan', 'Gaurav', 'Karan', 'Lokesh', 'Mohit', 'Naveen', 'Omkar', 'Rajat'] },
];

// [chance, outcome]
const OUTCOMES = [
  [32, { runs: 0 }], [30, { runs: 1 }], [8, { runs: 2 }], [1, { runs: 3 }],
  [11, { runs: 4 }], [5, { runs: 6 }], [5, { wicket: true }],
  [4, { extra: 'wide' }], [2, { extra: 'noball' }], [2, { extra: 'legbye' }],
];
const TOTAL = OUTCOMES.reduce((sum, [w]) => sum + w, 0);

function pick(rng) {
  let n = rng() * TOTAL;
  for (const [weight, outcome] of OUTCOMES) {
    n -= weight;
    if (n < 0) return outcome;
  }
  return OUTCOMES[0][1];
}

const newInnings = (cycle, innings, target) => ({
  cycle, innings, target, runs: 0, wickets: 0, legalBalls: 0, striker: 0, nonStriker: 1, nextBatter: 2,
});

function templateLine(b) {
  const who = `${b.bowler} to ${b.striker}`;
  if (b.wicket) return `${who}, OUT! ${b.wicket.playerOut} is ${b.wicket.type}.`;
  if (b.extras.type === 'wide') return `${who}, wide.`;
  if (b.extras.type === 'noball') return `${who}, no-ball, ${b.runsBat} off the bat.`;
  if (b.extras.type === 'legbye') return `${who}, leg bye.`;
  if (b.runsBat === 6) return `${who}, SIX!`;
  if (b.runsBat === 4) return `${who}, FOUR!`;
  return `${who}, ${b.runsBat === 0 ? 'no run' : `${b.runsBat} run${b.runsBat > 1 ? 's' : ''}`}.`;
}

// Pure function: previous ball (or null) -> next ball. All match state travels in ball.after.
export function nextDelivery(last, rng = Math.random) {
  let s;
  if (!last) s = newInnings(1, 1, null);
  else if (!last.inningsEnd) s = { ...last.after };
  else if (last.innings === 1) s = newInnings(last.cycle, 2, last.after.runs + 1);
  else s = newInnings(last.cycle + 1, 1, null);

  const batting = TEAMS[s.innings - 1];
  const bowling = TEAMS[2 - s.innings];
  const over = Math.floor(s.legalBalls / 6);
  const o = pick(rng);
  const b = {
    cycle: s.cycle, innings: s.innings, over, battingTeam: batting.name,
    striker: batting.players[s.striker], nonStriker: batting.players[s.nonStriker],
    bowler: bowling.players[6 + (over % 5)],
    runsBat: o.runs || 0, extras: { type: o.extra || null, runs: 0 }, wicket: null,
  };
  if (o.extra === 'wide' || o.extra === 'legbye') b.extras.runs = 1;
  if (o.extra === 'noball') { b.extras.runs = 1; b.runsBat = rng() < 0.2 ? 4 : rng() < 0.5 ? 1 : 0; }
  b.isLegal = o.extra !== 'wide' && o.extra !== 'noball';
  b.totalRuns = b.runsBat + b.extras.runs;
  if (o.wicket) b.wicket = { type: ['bowled', 'caught', 'lbw'][Math.floor(rng() * 3)], playerOut: b.striker };

  s.runs += b.totalRuns;
  if (b.isLegal) s.legalBalls += 1;
  b.ballInOver = s.legalBalls - over * 6;

  if (b.wicket) {
    s.wickets += 1;
    if (s.wickets < 10) s.striker = s.nextBatter++;
  }
  const ran = o.extra === 'legbye' ? 1 : b.runsBat;
  if (ran % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  if (b.isLegal && s.legalBalls % 6 === 0) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];

  b.inningsEnd = s.wickets >= 10 || s.legalBalls >= 120 || (s.target !== null && s.runs >= s.target);
  b.after = s;
  b.commentary = templateLine(b);
  return b;
}
