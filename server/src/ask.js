import { Ball } from './models.js';
import { TEAMS } from './simulator.js';
import { overs, runRate } from './scoring.js';
import { understand } from './ai.js';

const REFUSE = "I can't answer that from the match data I have.";
const PLAYERS = TEAMS.flatMap((t) => t.players);

// Every number below comes from the database, never from the AI.
export async function answer(matchId, question) {
  const { intent, player } = await understand(question, PLAYERS);
  const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  if (!last || intent === 'unsupported') return REFUSE;

  const { cycle, innings, after } = last;
  const balls = await Ball.find({ matchId, cycle, innings }).sort({ seq: 1 }).lean();
  const team = last.battingTeam;

  switch (intent) {
    case 'score':
      return `${team} are ${after.runs}/${after.wickets} after ${overs(after.legalBalls)} overs.`;
    case 'run_rate':
      return `${team}'s run rate is ${runRate(after.runs, after.legalBalls)}.`;
    case 'target':
      if (innings === 1) return 'There is no target yet. This is the first innings.';
      return `The target is ${after.target}. ${team} need ${Math.max(0, after.target - after.runs)} more runs from ${120 - after.legalBalls} balls.`;
    case 'top_scorer': {
      const totals = {};
      for (const b of balls) totals[b.striker] = (totals[b.striker] || 0) + b.runsBat;
      const best = Math.max(...Object.values(totals));
      const names = Object.keys(totals).filter((n) => totals[n] === best);
      return `Top score for ${team} in this innings: ${names.join(' and ')} with ${best}.`;
    }
    case 'batter_runs': {
      const faced = balls.filter((b) => b.striker === player);
      if (!faced.length) return REFUSE;
      return `${player} has scored ${faced.reduce((s, b) => s + b.runsBat, 0)} runs in this innings.`;
    }
    case 'bowler_wickets': {
      const bowled = balls.filter((b) => b.bowler === player);
      if (!bowled.length) return REFUSE;
      return `${player} has taken ${bowled.filter((b) => b.wicket).length} wicket(s) in this innings.`;
    }
    case 'last_wicket': {
      const w = balls.findLast((b) => b.wicket);
      return w ? `${w.wicket.playerOut} was out ${w.wicket.type}, bowled by ${w.bowler}.` : 'No wicket has fallen in this innings.';
    }
    case 'last_over': {
      const done = after.legalBalls % 6 === 0 && last.isLegal ? last.over : last.over - 1;
      if (done < 0) return 'No over has been completed in this innings.';
      const over = balls.filter((b) => b.over === done);
      const marks = over.map((b) => (b.wicket ? 'W' : b.extras.type === 'wide' ? 'wd' : b.extras.type === 'noball' ? `nb+${b.runsBat}` : b.totalRuns));
      return `Over ${done + 1}: ${marks.join(', ')}. ${over.reduce((s, b) => s + b.totalRuns, 0)} runs.`;
    }
    default:
      return REFUSE;
  }
}
