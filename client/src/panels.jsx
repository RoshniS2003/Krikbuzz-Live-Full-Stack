
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const overText = (n) => `${Math.floor(n / 6)}.${n % 6}`;

const mark = (b) =>
  b.wicket
    ? 'W'
    : b.extras.type === 'wide'
      ? 'wd'
      : b.extras.type === 'noball'
        ? 'nb'
        : b.totalRuns;

export function Scoreboard({ ball, status }) {
  if (!ball) {
    return (
      <section className="card score" aria-busy="true">
        <p>
          {status === 'Live'
            ? 'No balls yet'
            : status === 'Connecting…'
              ? 'Loading match…'
              : 'Match data is not available yet'}
        </p>
      </section>
    );
  }

  const s = ball.after;
  const need = s.target ? Math.max(0, s.target - s.runs) : 0;

  return (
    <section className="card score" aria-label="Scoreboard">
      <div className="team-banner">
        <div className="team">
          <img
            src="https://placehold.co/100x100/e94b35/ffffff?text=RR"
            alt="Raipur Rockets logo"
          />
          <strong>{ball.battingTeam}</strong>
        </div>

        <span className="vs">VS</span>

        <div className="team">
          <img
            src="https://placehold.co/100x100/2563eb/ffffff?text=OP"
            alt="Opponent team logo"
          />
          <strong>Opponent</strong>
        </div>
      </div>

      <div className="score-details">
        <p>INNINGS {ball.innings} · MATCH #{ball.cycle}</p>

        <p className="big">
          {s.runs}/{s.wickets}
          <small> ({overText(s.legalBalls)} ov)</small>
        </p>

        <p>
          Run rate:{' '}
          {s.legalBalls
            ? ((s.runs * 6) / s.legalBalls).toFixed(2)
            : '0.00'}
        </p>

        {s.target > 0 && (
          <p>
            Target: {s.target} · Need: {need} from {120 - s.legalBalls}
          </p>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {ball.wicket
          ? `Wicket. ${ball.wicket.playerOut} is out. ${s.runs} for ${s.wickets}`
          : ''}
      </p>
    </section>
  );
}

export function Feed({ balls, status }) {
  if (!balls.length) {
    return (
      <p className="empty">
        {status === 'Live' || status === 'Connecting…'
          ? 'Waiting for the first ball…'
          : 'No balls to show while disconnected.'}
      </p>
    );
  }

  return (
    <ol className="feed">
      {[...balls].reverse().map((b) => (
        <li key={b.seq}>
          <span className="muted">
            {b.over}.{b.ballInOver}
          </span>

          <span
            className={`mark ${
              b.wicket ? 'out' : b.runsBat >= 4 ? 'boundary' : ''
            }`}
          >
            {mark(b)}
          </span>

          <span>
            {b.commentary}
            {b.commentarySource === 'ai' && (
              <span className="tag">AI</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

// Same rule as server/src/scoring.js
function nextOpenOver(ball) {
  if (!ball) {
    return { cycle: 1, innings: 1, over: 0 };
  }

  if (!ball.inningsEnd && ball.over < 19) {
    return {
      cycle: ball.cycle,
      innings: ball.innings,
      over: ball.over + 1,
    };
  }

  return ball.innings === 1
    ? { cycle: ball.cycle, innings: 2, over: 0 }
    : { cycle: ball.cycle + 1, innings: 1, over: 0 };
}

export function Predict({ ball, token }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(null);
  const [error, setError] = useState('');

  const open = nextOpenOver(ball);

  const picked = mine?.find(
    (p) =>
      p.cycle === open.cycle &&
      p.innings === open.innings &&
      p.over === open.over
  );

  useEffect(() => {
    setMessage('');
  }, [open.cycle, open.innings, open.over]);

  const load = useCallback(() => {
    if (!token) {
      setMine(null);
      return;
    }

    api('/matches/demo/predictions', { token })
      .then((d) => {
        setMine(d.predictions);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function predict(bucket) {
    setBusy(true);

    try {
      await api('/matches/demo/predictions', {
        token,
        body: {
          innings: open.innings,
          over: open.over,
          bucket,
        },
      });

      setMessage(
        `Saved ${bucket} for innings ${open.innings}, over ${open.over + 1}`
      );

      load();
    } catch (e) {
      setMessage(e.message);
    }

    setBusy(false);
  }

  return (
    <>
      <p>
        Runs in <strong>over {open.over + 1}</strong> (innings {open.innings})?
        Locks when the over starts.
      </p>

      <div className="row">
        {['0-5', '6-10', '11+'].map((b) => (
          <button
            key={b}
            disabled={!token || !ball || busy || Boolean(picked)}
            onClick={() => predict(b)}
          >
            {b} runs
          </button>
        ))}
      </div>

      {!token && <p className="muted">Log in to predict.</p>}

      <p role="status">
        {picked
          ? `You picked ${picked.bucket} for over ${open.over + 1}. You can predict again when the next over opens.`
          : message}
      </p>

      {token && (
        <>
          <h3>My predictions</h3>

          {error && (
            <p className="error" role="alert">
              {error} <button onClick={load}>Retry</button>
            </p>
          )}

          {!mine && !error && <p>Loading…</p>}

          {mine && !mine.length && (
            <p className="empty">
              You have not predicted any over yet.
            </p>
          )}

          {mine?.length > 0 && (
            <ul className="mine">
              {mine.map((p) => (
                <li key={p.id}>
                  Match {p.cycle}, innings {p.innings}, over {p.over + 1}:{' '}
                  <strong>{p.bucket}</strong>{' '}
                  <span className="muted">
                    {p.status === 'scored'
                      ? `${p.points} points`
                      : p.status === 'void'
                        ? 'over not bowled'
                        : 'waiting'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

export function Leaderboard() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api('/matches/demo/leaderboard')
      .then((d) => {
        setRows(d.leaderboard);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  if (error) {
    return (
      <p className="error" role="alert">
        {error} <button onClick={load}>Retry</button>
      </p>
    );
  }

  if (!rows) return <p>Loading…</p>;

  if (!rows.length) {
    return <p className="empty">No predictions scored yet.</p>;
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Fan</th>
          <th>Points</th>
        </tr>
      </thead>

      <tbody>
        {rows.map((r) => (
          <tr key={r.rank}>
            <td>{r.rank}</td>
            <td>{r.name}</td>
            <td>{r.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TextForm({ label, button, onSend, disabled, max }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();

    if (!text.trim()) return;

    setBusy(true);
    setError('');

    try {
      await onSend(text);
      setText('');
    } catch (err) {
      setError(err.message);
    }

    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <label>
        {label}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={max}
          disabled={disabled}
          placeholder={disabled ? 'Log in first' : ''}
        />
      </label>

      <button disabled={disabled || busy}>
        {busy ? 'Sending…' : button}
      </button>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function Chat({ messages, token, state, onRetry }) {
  return (
    <>
      <ul className="chat" aria-live="polite">
        {state === 'loading' && !messages.length && (
          <li>Loading chat…</li>
        )}

        {state === 'error' && (
          <li className="error" role="alert">
            Could not load chat. <button onClick={onRetry}>Retry</button>
          </li>
        )}

        {state === 'ready' && !messages.length && (
          <li className="empty">Be the first to chat.</li>
        )}

        {[...messages].reverse().map((m) => (
          <li key={m.id}>
            <strong>{m.name}:</strong> {m.text}
          </li>
        ))}
      </ul>

      <TextForm
        label="Message"
        button="Send"
        max={300}
        disabled={!token}
        onSend={(text) =>
          api('/matches/demo/chat', {
            token,
            body: { text },
          })
        }
      />
    </>
  );
}

export function Ask({ token }) {
  const [log, setLog] = useState([]);

  async function ask(question) {
    const { answer } = await api('/matches/demo/ask', {
      token,
      body: { question },
    });

    setLog((old) =>
      [{ question, answer, id: Date.now() }, ...old].slice(0, 10)
    );
  }

  return (
    <>
      <TextForm
        label="Your question"
        button="Ask"
        max={200}
        disabled={!token}
        onSend={ask}
      />

      <div aria-live="polite">
        {!log.length && (
          <p className="empty">
            Try: “What is the score?” or “What happened in the last over?”
          </p>
        )}

        {log.map((x) => (
          <p key={x.id}>
            <strong>{x.question}</strong>
            <br />
            {x.answer}
          </p>
        ))}
      </div>
    </>
  );
}

export function Auth({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();

    const body = Object.fromEntries(new FormData(e.currentTarget));

    setBusy(true);
    setError('');

    try {
      onLogin(await api(`/auth/${mode}`, { body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{mode === 'login' ? 'Log in' : 'Create account'}</h2>

      {mode === 'signup' && (
        <label>
          Name
          <input name="name" required maxLength={40} autoComplete="name" />
        </label>
      )}

      <label>
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
        />
      </label>

      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={
            mode === 'login' ? 'current-password' : 'new-password'
          }
        />
      </label>

      <div className="row">
        <button disabled={busy}>
          {busy
            ? 'Please wait…'
            : mode === 'login'
              ? 'Log in'
              : 'Sign up'}
        </button>

        <button
          type="button"
          className="link"
          onClick={() =>
            setMode(mode === 'login' ? 'signup' : 'login')
          }
        >
          {mode === 'login'
            ? 'New here? Sign up'
            : 'Have an account? Log in'}
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
