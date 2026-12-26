const API = import.meta.env.VITE_API_URL || '';
export const WS_URL = import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

export async function api(path, { body, token } = {}) {
  let res;
  try {
    res = await fetch(`${API}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) window.dispatchEvent(new Event('kb-logout'));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}

export const session = {
  load() { try { return JSON.parse(localStorage.getItem('kb-session')); } catch { return null; } },
  save(value) {
    try {
      if (value) localStorage.setItem('kb-session', JSON.stringify(value));
      else localStorage.removeItem('kb-session');
    } catch { /* private window */ }
  },
};
