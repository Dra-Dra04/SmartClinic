import axios from 'axios';

export const TOKEN_KEY = 'smartclinic_jwt_token';
export const AUTH_EXPIRED_EVENT = 'smartclinic:auth-expired';

export const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://localhost:7295/api',
  headers: { Accept: 'application/json' },
  timeout: 10000,
  withCredentials: true,
});

export interface SessionInfo {
  sessionId: string;
  accessToken: string;
  accessTokenExpiresAtUtc: string;
  idleUntilUtc: string;
  expiresAtUtc: string;
}
const sessionKey = 'smartclinic.session';
const activityKey = (id: string) => 'smartclinic.idle.' + id;
function current(): SessionInfo | null {
  return JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
}
export function saveSession(session: SessionInfo) {
  if (session.sessionId) sessionStorage.setItem(sessionKey, JSON.stringify(session));
  sessionStorage.setItem(TOKEN_KEY, session.accessToken);
}
function expire() {
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
}
async function locked<T>(id: string, action: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request('smartclinic.session.' + id, action) : action();
}
const clientHeaders = { 'X-Session-Client': 'web' };
export function endSession() {
  const session = current();
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(TOKEN_KEY);
  if (!session) return;
  void locked(session.sessionId, () => axiosClient.post('/auth/logout', { sessionId: session.sessionId }, {headers:clientHeaders}))
    .catch(() => {});
  localStorage.removeItem(activityKey(session.sessionId));
}
function deadline(session: SessionInfo) {
  return Math.min(Date.parse(session.expiresAtUtc), Math.max(Date.parse(session.idleUntilUtc),
    Number(localStorage.getItem(activityKey(session.sessionId)) || 0)));
}
const inFlight = new Map<string, Promise<string>>();
function refresh(session: SessionInfo) {
  const pending = inFlight.get(session.sessionId);
  if (pending) return pending;
  const operation = locked(session.sessionId, async () => {
    const latest = current();
    if (latest?.sessionId !== session.sessionId) throw new Error('Phiên đăng nhập đã thay đổi.');
    if (latest.accessToken !== session.accessToken) return latest.accessToken;
    try {
      const { data } = await axiosClient.post<SessionInfo>('/auth/refresh', {sessionId:session.sessionId}, {headers:clientHeaders});
      if (current()?.sessionId !== session.sessionId) throw new Error('Phiên đăng nhập đã thay đổi.');
      saveSession(data);
      return data.accessToken;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401 && current()?.sessionId === session.sessionId) expire();
      throw error;
    }
  }).finally(() => inFlight.delete(session.sessionId));
  inFlight.set(session.sessionId, operation);
  return operation;
}
const publicAuth = (url?: string) => ['/auth/login','/auth/register','/auth/refresh','/auth/logout'].includes(url || '');
axiosClient.interceptors.request.use(async config => {
  if (publicAuth(config.url)) return config;
  let token = sessionStorage.getItem(TOKEN_KEY);
  const session = current();
  if (session && token) {
    if (deadline(session) <= Date.now()) { expire(); throw new Error('Phiên đăng nhập đã hết hạn.'); }
    if (Date.parse(session.accessTokenExpiresAtUtc) <= Date.now() + 60_000) token = await refresh(session);
    Object.assign(config, {sessionId: session.sessionId});
  }
  if (token) config.headers.Authorization = 'Bearer ' + token;
  return config;
});
axiosClient.interceptors.response.use(r => r, async error => {
  const config = error.config;
  if (error.response?.status !== 401 || !config?.headers?.Authorization || publicAuth(config.url)) throw error;
  const session = current();
  if (session && session.sessionId === config.sessionId && !config.sessionRetried) {
    config.sessionRetried = true;
    if (config.headers.Authorization === 'Bearer ' + session.accessToken) await refresh(session);
    return axiosClient.request(config);
  }
  if (config.headers.Authorization === 'Bearer ' + sessionStorage.getItem(TOKEN_KEY)) expire();
  throw error;
});

export function watchSession(notice: (message: string) => void) {
  let pending = false, lastSend = 0, sending = false;
  const touch = () => { if (current()) { pending = true; tick(); } };
  const tick = () => {
    const session = current();
    if (!session) { pending = false; notice(''); return; }
    const remaining = deadline(session) - Date.now();
    if (remaining <= 0) { expire(); notice(''); return; }
    notice(remaining <= 60_000 ? 'Phiên đăng nhập sẽ hết hạn trong vòng một phút.' : '');
    if (!pending || sending || Date.now() - lastSend < 15_000) return;
    pending = false; sending = true; lastSend = Date.now();
    void axiosClient.post('/auth/activity').then(({data}) => {
      if (current()?.sessionId === session.sessionId) localStorage.setItem(activityKey(session.sessionId), String(Date.parse(data.idleUntilUtc)));
    }).catch(() => {}).finally(() => { sending = false; });
  };
  const events = ['pointerdown', 'keydown', 'input', 'wheel'];
  events.forEach(event => window.addEventListener(event, touch, {passive:true}));
  const timer = window.setInterval(tick, 5_000);
  return () => { clearInterval(timer); events.forEach(event => window.removeEventListener(event, touch)); };
}

export default axiosClient;
