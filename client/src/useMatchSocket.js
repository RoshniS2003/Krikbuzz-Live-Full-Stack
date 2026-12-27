import { useEffect, useRef, useState } from 'react';
import { api, WS_URL } from './api.js';

export default function useMatchSocket(matchId) {
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [status, setStatus] = useState('Connecting…');
  const [chatState, setChatState] = useState('loading');
  const reconnect = useRef(() => {});
  const reloadChat = useRef(() => {});

  useEffect(() => {
    let ws, retry, watchdog, stopped = false, attempt = 0, lastSeq = null, lastAt = Date.now(), polling = false;

    const addChat = (list) => setChat((old) => {
      const byId = new Map([...old, ...list].map((m) => [m.id, m]));
      return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-50);
    });
    const loadChat = () => {
      setChatState('loading');
      api(`/matches/${matchId}/chat`)
        .then((d) => { addChat(d.messages); setChatState('ready'); })
        .catch(() => setChatState('error'));
    };
    // Forget the current socket completely. A dead mobile connection may never fire "close".
    const drop = () => {
      clearTimeout(retry);
      clearTimeout(watchdog);
      if (!ws) return;
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
      ws = null;
    };
    const again = () => {
      drop();
      if (stopped) return;
      setStatus(navigator.onLine ? 'Reconnecting…' : 'Offline');
      retry = setTimeout(connect, Math.min(1000 * 2 ** attempt++, 15000) + Math.random() * 500);
    };
    // A ball arrives at least every 3 seconds, so 10 silent seconds means the link is dead.
    const watch = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(again, 10000);
    };

    async function connect() {
      drop();
      try {
        if (lastSeq === null) {
          // First visit: only ask for the recent balls, not the whole history
          const { matches } = await api('/matches');
          lastSeq = Math.max(0, (matches.find((m) => m.id === matchId)?.lastSeq || 0) - 40);
        }
      } catch { return again(); }
      if (stopped) return;
      drop(); // never keep two sockets
      ws = new WebSocket(`${WS_URL}/ws?matchId=${matchId}&since=${lastSeq}`);
      watch();
      ws.onopen = () => { setStatus('Live'); loadChat(); };
      ws.onmessage = (event) => {
        const m = JSON.parse(event.data);
        if (m.type === 'ball') {
          if (m.seq <= lastSeq) return; // duplicate
          if (m.seq !== lastSeq + 1) return again(); // gap: replay from lastSeq
          lastSeq = m.seq;
          lastAt = Date.now();
          attempt = 0;
          watch();
          setStatus('Live');
          setBalls((old) => [...old, m].slice(-60));
        } else if (m.type === 'commentary') {
          setBalls((old) => old.map((b) => (b.seq === m.ballSeq ? { ...b, commentary: m.commentary, commentarySource: m.commentarySource } : b)));
        } else if (m.type === 'chat') addChat([m.message]);
      };
      ws.onclose = again;
    }

    // Backup: if the live connection is quiet, fetch the missed balls over normal HTTP
    const poll = setInterval(async () => {
      if (polling || lastSeq === null || Date.now() - lastAt < 5000) return;
      polling = true;
      try {
        const data = await api(`/matches/${matchId}/balls?since=${lastSeq}`);
        const fresh = data.balls.filter((b) => b.seq > lastSeq);
        if (fresh.length && !stopped) {
          lastSeq = fresh.at(-1).seq;
          setBalls((old) => [...old, ...fresh].slice(-60));
          setStatus('Live');
        }
      } catch { /* the socket keeps retrying */ }
      polling = false;
    }, 2500);

    const offline = () => { drop(); setStatus('Offline'); };
    const online = () => { attempt = 0; connect(); };
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    reconnect.current = online;
    reloadChat.current = loadChat;

    connect();
    return () => {
      stopped = true;
      clearInterval(poll);
      drop();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [matchId]);

  return { balls, chat, chatState, status, reconnect: () => reconnect.current(), reloadChat: () => reloadChat.current() };
}
