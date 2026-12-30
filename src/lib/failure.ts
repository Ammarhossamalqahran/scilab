// One place failures are reported from, so every page failure lands on the same screen
// (see components/ErrorScreen.tsx). A response carries its real status; a request that never
// reached the server is the offline case and never gets a made-up code.
export type Failure = { kind: 'http'; status: number } | { kind: 'offline' } | { kind: 'signin' };

const EVENT = 'scilab-failure';

export function reportFailure(failure: Failure) {
  try { window.dispatchEvent(new CustomEvent<Failure>(EVENT, { detail: failure })); } catch { /* nothing to show it on */ }
}

export function onFailure(handler: (failure: Failure) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<Failure>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

// fetch for the calls a page's own content depends on. A 4xx/5xx sends the real status to the
// error screen; a request that never reached the server (offline, DNS, dropped) is the offline
// case. The response is still returned, so a caller that can carry on quietly still can.
// Background calls (progress sync, push, visit counting) and score submissions keep their own
// inline handling: a 429 while posting a score must not replace the page.
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (error) {
    reportFailure({ kind: 'offline' });
    throw error;
  }
  if (res.status === 401) {
    // Registration is mandatory now, so a signed-out visitor is the normal first state, not an error. It gets a
    // sign-in screen; every other status keeps the error screen it had.
    let why = '';
    try { why = ((await res.clone().json()) as { error?: string }).error ?? ''; } catch { /* not json */ }
    if (why === 'no_session') reportFailure({ kind: 'signin' });
    else reportFailure({ kind: 'http', status: 401 });
    return res;
  }
  if (res.status >= 400) reportFailure({ kind: 'http', status: res.status });
  return res;
}
