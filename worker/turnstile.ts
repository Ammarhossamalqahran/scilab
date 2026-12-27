// Cloudflare Turnstile: the "I am not a robot" check that runs without a puzzle.
// It is only active when TURNSTILE_SECRET is set on the Worker; without it the site behaves as before.
// The token comes from the widget on the page and is single use, so a replayed post is refused.
const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileConfigured(secret: string | undefined): boolean {
  return typeof secret === 'string' && secret.length > 10;
}

export async function turnstileOk(secret: string | undefined, token: unknown, ip: string | null): Promise<boolean> {
  if (!turnstileConfigured(secret)) return true;
  if (typeof token !== 'string' || token.length < 10 || token.length > 4000) return false;
  try {
    const body = new URLSearchParams();
    body.set('secret', secret as string);
    body.set('response', token);
    if (ip) body.set('remoteip', ip);
    const res = await fetch(VERIFY, { method: 'POST', body });
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    return data?.success === true;
  } catch { return false; }
}
