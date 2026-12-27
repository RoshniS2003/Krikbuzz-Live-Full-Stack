import { useEffect, useState } from 'react';
import { api, session } from './api.js';
import useMatchSocket from './useMatchSocket.js';
import { Feed, Predict, Leaderboard, Chat, Ask, Auth } from './panels.jsx';

const TEAMS = {
  'Raipur Rockets': { crest: '/img/rockets.png', player: '/img/player-rockets.jpg' },
  'Bhilai Blazers': { crest: '/img/blazers.png', player: '/img/player-blazers.jpg' },
};
const TITLES = { Feed: 'Ball-by-ball feed', Predict: 'Predict the next over', Chat: 'Fan chat', Ask: 'Ask the Match' };
const ICONS = { Feed: '📊', Predict: '🏆', Chat: '💬', Ask: '❓' };

function Team({ name }) {
  return (
    <div className="team">
      <img src={TEAMS[name].crest} alt="" />
      <span>{name}</span>
    </div>
  );
}

function Hero({ ball, status }) {
  const s = ball?.after;
  const batting = ball?.battingTeam || 'Raipur Rockets';
  const bowling = Object.keys(TEAMS).find((t) => t !== batting);
  return (
    <section className="hero" aria-label="Scoreboard" aria-busy={!ball}>
      <p className="chip">
        {status === 'Live' && <span className="dot" aria-hidden="true" />}
        {status === 'Live' ? 'Live cricket · ' : ''}Today's match{ball ? ` · Innings ${ball.innings} · Match #${ball.cycle}` : ''}
      </p>
      <h2 className="versus"><Team name={batting} /><img className="vs" src="/img/vs.png" alt="versus" /><Team name={bowling} /></h2>
      {ball ? (
        <>
          <p className="scorepill">{s.runs}/{s.wickets} <small>({Math.floor(s.legalBalls / 6)}.{s.legalBalls % 6} ov)</small></p>
          <p className="statpill">
            Run rate <b>{s.legalBalls ? ((s.runs * 6) / s.legalBalls).toFixed(2) : '0.00'}</b>
            {s.target ? <> · Target <b>{s.target}</b> · Need <b>{Math.max(0, s.target - s.runs)}</b> from <b>{120 - s.legalBalls}</b> balls</> : ' · First innings'}
          </p>
          <p className="sr-only" aria-live="polite">{ball.wicket ? `Wicket. ${ball.wicket.playerOut} is out. ${s.runs} for ${s.wickets}` : ''}</p>
        </>
      ) : <p className="statpill">{status === 'Connecting…' || status === 'Live' ? 'Loading match…' : 'Match data is not available yet'}</p>}
      <img className="hero-ball" src="/img/ball.png" alt="" />
    </section>
  );
}

function Highlights({ balls }) {
  const list = balls.filter((b) => b.wicket || b.runsBat >= 4).slice(-3).reverse();
  return (
    <section className="card" aria-labelledby="h-high">
      <h2 id="h-high" className="head"><span aria-hidden="true">⭐</span> Highlights</h2>
      {!list.length && <p className="empty">Fours, sixes and wickets will appear here.</p>}
      {list.map((b) => {
        const kind = b.wicket ? 'WICKET' : b.runsBat === 6 ? 'SIX' : 'FOUR';
        return (
          <article key={b.seq} className="hl">
            <img src={TEAMS[b.battingTeam].player} alt="" />
            <div>
              <p><span className={`kind ${kind.toLowerCase()}`}>{kind}</span> <b>Over {b.over}.{b.ballInOver} · {b.wicket ? b.wicket.playerOut : b.striker}</b></p>
              <p>{b.commentary}</p>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export default function App() {
  const [auth, setAuth] = useState(session.load);
  const [showAuth, setShowAuth] = useState(false);
  const [tab, setTab] = useState('Feed');
  const [adminError, setAdminError] = useState('');
  const { balls, chat, chatState, status, reconnect, reloadChat } = useMatchSocket('demo');
  const ball = balls.at(-1);
  const down = status === 'Reconnecting…' || status === 'Offline';
  const [showDown, setShowDown] = useState(false);
  useEffect(() => {
    if (!down) return setShowDown(false);
    const t = setTimeout(() => setShowDown(true), 3000);
    return () => clearTimeout(t);
  }, [down]);
  const token = auth?.token;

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
    Chat: <Chat messages={chat} token={token} state={chatState} onRetry={reloadChat} />,
    Ask: <Ask token={token} />,
  };

  return (
    <div className="page">
      <header>
        <img className="logo" src="/img/logo.png" alt="" />
        <h1>Krikbuzz <span>Live</span></h1>
        <nav aria-label="Sections">
          {Object.keys(TITLES).map((t) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              <span aria-hidden="true">{ICONS[t]}</span> {t}
            </button>
          ))}
        </nav>
        <div className="account">
          <span role="status" className={`status ${status === 'Live' ? 'live' : ''}`}>● {status}</span>
          {auth ? (
            <>
              <button className="plain" onClick={logout}>Log out</button>
              <span className="user"><span className="avatar" aria-hidden="true">{auth.user.name[0].toUpperCase()}</span>{auth.user.name}</span>
            </>
          ) : <button onClick={() => setShowAuth(!showAuth)} aria-expanded={showAuth}>Log in</button>}
        </div>
      </header>

      {showAuth && !auth && <Auth onLogin={login} />}
      {showDown && down && (
        <div className="banner" role="alert">
          {status === 'Offline' ? 'You are offline.' : 'Connection lost. Trying again…'} Scores may be old.
          <button onClick={reconnect}>Retry now</button>
        </div>
      )}

      <div className="grid">
        <main>
          <Hero ball={ball} status={status} />
          {auth?.user.role === 'admin' && <p><button onClick={simulate}>Admin: bowl one ball</button> <span className="error">{adminError}</span></p>}
          {Object.keys(TITLES).map((t) => (
            <section key={t} className="card" hidden={tab !== t} aria-labelledby={`h-${t}`}>
              <h2 id={`h-${t}`} className="head"><span aria-hidden="true">{t === 'Feed' ? '🔴' : ICONS[t]}</span> {TITLES[t]}</h2>
              {panel[t]}
            </section>
          ))}
        </main>
        <aside>
          <Highlights balls={balls} />
          <section className="card board" aria-labelledby="h-board">
            <h2 id="h-board" className="head"><span aria-hidden="true">🏆</span> Leaderboard</h2>
            <Leaderboard />
          </section>
          <img className="promo" src="/img/promo.jpg" alt="Play, predict, win" />
        </aside>
      </div>
    </div>
  );
}
