import { isIos, isStandalone, pushSupported } from './pushReminders';

// Owner session. The token is issued by the Worker after it verified a Google ID token for the owner's
// email. It is only a handle: every admin request is checked again on the server, so editing this value
// in the browser cannot grant anything. It is used only to decide whether to show the "Admin" link.
const KEY = 'scilab-admin-session';
export const getAdminSession = (): string => { try { return window.localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setAdminSession = (v: string) => { try { window.localStorage.setItem(KEY, v); window.dispatchEvent(new Event('scilab-admin-session')); } catch { /* ignored */ } };
export const clearAdminSession = () => { try { window.localStorage.removeItem(KEY); window.dispatchEvent(new Event('scilab-admin-session')); } catch { /* ignored */ } };

const keyBytes = (b64: string) => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
export type AlertState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';
export async function alertState(): Promise<AlertState> {
  if (isIos() && !isStandalone()) return 'needs-install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    // The registration can be missing for a moment on a fresh load while the worker installs, and reading it
    // too early used to answer "off" and put the button back after a reload even though the device was
    // subscribed. Wait for the worker to be ready, with a ceiling so a broken worker cannot hang the panel.
    const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      ?? await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>((r) => setTimeout(() => r(undefined), 3000))]);
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch { return 'off'; }
}
// Every step says which step it was when it fails. A generic "could not turn on" told nobody anything, and the
// last time this broke the only clue was a button that stayed a button.
export class AlertFailure extends Error {
  constructor(public step: 'permission' | 'worker' | 'vapid' | 'subscribe' | 'server', public detail: string) { super(`${step}:${detail}`); }
}
async function register(key: string, action: 'subscribe' | 'unsubscribe', endpoint: string) {
  const res = await fetch('/api/admin/push', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ action, endpoint }) });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new AlertFailure('server', `${res.status} ${body.error ?? ''}`.trim());
  }
}
// Must run from a tap. Registers THIS device for owner alerts; the server accepts it only with a valid admin credential.
export async function enableAdminAlerts(key: string): Promise<AlertState> {
  if (!pushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  let reg: ServiceWorkerRegistration;
  try {
    // Reuse the registration that is already there: registering again on every tap is how a worker that is
    // already active gets asked to install a second time for nothing.
    reg = await navigator.serviceWorker.getRegistration('/sw.js') ?? await navigator.serviceWorker.register('/sw.js');
    reg = await Promise.race([navigator.serviceWorker.ready, Promise.reject(new AlertFailure('worker', 'not_ready'))]) as ServiceWorkerRegistration;
  } catch (e) {
    throw e instanceof AlertFailure ? e : new AlertFailure('worker', String((e as Error)?.message ?? e).slice(0, 80));
  }
  let vapid = '';
  try {
    vapid = ((await (await fetch('/api/push/vapid-key')).json()) as { key?: string }).key ?? '';
    if (!vapid) throw new Error('empty');
  } catch (e) {
    throw new AlertFailure('vapid', String((e as Error)?.message ?? e).slice(0, 80));
  }
  let sub: PushSubscription;
  try {
    sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapid) });
  } catch (e) {
    throw new AlertFailure('subscribe', `${(e as Error)?.name ?? 'error'}: ${String((e as Error)?.message ?? e)}`.slice(0, 120));
  }
  await register(key, 'subscribe', sub.endpoint);
  return 'on';
}
export async function disableAdminAlerts(key: string): Promise<AlertState> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await register(key, 'unsubscribe', sub.endpoint).catch(() => undefined);
  return alertState();
}
