import { useEffect, useState } from 'react';
import { api, session } from './api.js';
import useMatchSocket from './useMatchSocket.js';
import { Feed, Predict, Leaderboard, Chat, Ask, Auth } from './panels.jsx';

const TEAMS = ['Raipur Rockets', 'Bhilai Blazers'];
const TITLES = { Feed: 'Ball-by-ball feed', Predict: 'Predict the next over', Leaderboard: 'Leaderboard', Chat: 'Fan chat', Ask: 'Ask the Match' };
const ICONS = { Feed: '🏏', Predict: '🎯', Leaderboard: '🏆', Chat: '💬', Ask: '❓' };

function useWide() {
  const query = '(min-width: 1000px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setWide(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  return wide;
}

function Hero({ ball, status }) {
  const s = ball?.after;
  const batting = ball?.battingTeam || TEAMS[0];
  const bowling = TEAMS.find((t) => t !== batting);
  const left = s ? 120 - s.legalBalls : 0;
  return (
    <section className="hero" aria-label="Scoreboard" aria-busy={!ball}>
      <p className="eyebrow">{ball ? `Today's match · Innings ${ball.innings} · Match #${ball.cycle}` : "Today's match"}</p>
      <h2 className="versus"><span>{batting}</span> <em>VS</em> <span>{bowling}</span></h2>
      {ball ? (
        <>
          <p className="big">{s.runs}/{s.wickets} <small>({Math.floor(s.legalBalls / 6)}.{s.legalBalls % 6} ov)</small></p>
          <p>Run rate {s.legalBalls ? ((s.runs * 6) / s.legalBalls).toFixed(2) : '0.00'}
            {s.target ? ` · Target ${s.target} · Need ${Math.max(0, s.target - s.runs)} from ${left} balls` : ''}</p>
          <p className="sr-only" aria-live="polite">{ball.wicket ? `Wicket. ${ball.wicket.playerOut} is out. ${s.runs} for ${s.wickets}` : ''}</p>
        </>
      ) : <p>{status === 'Connecting…' || status === 'Live' ? 'Loading match…' : 'Match data is not available yet'}</p>}
    </section>
  );
}

function Highlights({ balls }) {
  const list = balls.filter((b) => b.wicket || b.runsBat >= 4).slice(-3).reverse();
  return (
    <section aria-labelledby="h-high">
      <h2 id="h-high" className="title">Highlights</h2>
      {!list.length && <p className="empty">Fours, sixes and wickets will appear here.</p>}
      <div className="cards">
        {list.map((b) => (
          <article key={b.seq} className={`hl ${b.wicket ? 'out' : b.runsBat === 6 ? 'six' : 'four'}`}>
            <strong>{b.wicket ? 'WICKET' : b.runsBat === 6 ? 'SIX' : 'FOUR'}</strong>
            <span>Over {b.over}.{b.ballInOver} · {b.wicket ? b.wicket.playerOut : b.striker}</span>
            <p>{b.commentary}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

// Calculated only from the balls on screen, and labelled that way
function InForm({ balls }) {
  if (!balls.length) return null;
  const totals = {};
  for (const b of balls) totals[b.striker] = (totals[b.striker] || 0) + b.runsBat;
  const [name, runs] = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="inform">
      <p>In form · last {balls.length} balls</p>
      <strong>{name}</strong>
      <span>{runs} runs</span>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(session.load);
  const [showAuth, setShowAuth] = useState(false);
  const [picked, setTab] = useState('Feed');
  const [adminError, setAdminError] = useState('');
  const { balls, chat, chatState, status, reconnect, reloadChat } = useMatchSocket('demo');
  const wide = useWide();
  const ball = balls.at(-1);
  const token = auth?.token;
  // On a wide screen the leaderboard is always visible on the right
  const tabs = Object.keys(TITLES).filter((t) => !(wide && t === 'Leaderboard'));
  const tab = tabs.includes(picked) ? picked : 'Feed';

  // After a refresh, check the saved login is still valid and pick up the current role
  useEffect(() => {
    const expired = () => { session.save(null); setAuth(null); setShowAuth(true); };
    window.addEventListener('kb-logout', expired);
    if (token) {
      api('/auth/me', { token })
        .then(({ user }) => { session.save({ token, user }); setAuth({ token, user }); })
        .catch(() => {});
    }
    return () => window.removeEventListener('kb-logout', expired);
  }, [token]);

  const login = (data) => { session.save(data); setAuth(data); setShowAuth(false); };
  const logout = () => { session.save(null); setAuth(null); };
  const simulate = () => api('/matches/demo/simulate', { token, body: {} }).then(() => setAdminError('')).catch((e) => setAdminError(e.message));

  const panel = {
    Feed: <Feed balls={balls} status={status} />,
    Predict: <Predict ball={ball} token={token} />,
    Leaderboard: wide ? null : <Leaderboard />,
    Chat: <Chat messages={chat} token={token} state={chatState} onRetry={reloadChat} />,
    Ask: <Ask token={token} />,
  };

  return (
    <div className="shell">
      <aside className="side">
        <h1>Krikbuzz <span>Live</span></h1>
        <nav aria-label="Sections">
          {tabs.map((t) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              <span aria-hidden="true">{ICONS[t]}</span> {t}
            </button>
          ))}
        </nav>
      </aside>

      <main>
        <div className="topbar">
          <span role="status" className={status === 'Live' ? 'live' : 'muted'}>● {status}</span>
          {auth
            ? <button onClick={logout}>Log out {auth.user.name}</button>
            : <button onClick={() => setShowAuth(!showAuth)} aria-expanded={showAuth}>Log in</button>}
        </div>
        {showAuth && !auth && <Auth onLogin={login} />}
        {(status === 'Reconnecting…' || status === 'Offline') && (
          <div className="banner" role="alert">
            {status === 'Offline' ? 'You are offline.' : 'Connection lost. Trying again…'} Scores may be old.
            <button onClick={reconnect}>Retry now</button>
          </div>
        )}
        <Hero ball={ball} status={status} />
        {wide && <Highlights balls={balls} />}
        {auth?.user.role === 'admin' && <p><button onClick={simulate}>Admin: bowl one ball</button> <span className="error">{adminError}</span></p>}
        {Object.keys(TITLES).map((t) => (
          <section key={t} className="card" hidden={tab !== t || !panel[t]} aria-labelledby={`h-${t}`}>
            <h2 id={`h-${t}`}>{TITLES[t]}</h2>
            {panel[t]}
          </section>
        ))}
        {!wide && <Highlights balls={balls} />}
      </main>

      {wide && (
        <aside className="right" aria-label="Leaderboard">
          <h2 className="title">Leaderboard</h2>
          <div className="card"><Leaderboard /></div>
          <InForm balls={balls} />
        </aside>
      )}
    </div>
  );
}