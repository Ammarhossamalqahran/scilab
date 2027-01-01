import { useEffect, useState } from 'react';

// The terms the sign-in asks about. The server owns the version: this file only remembers which version the
// visitor actually ticked, so the sign-in request can carry the exact one they saw.
export const TERMS_PATH = '/terms';
export const TERMS_VERSION_FALLBACK = '2027-01-02.2';

let agreedVersion = '';
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((fn) => fn());

export const agreedTerms = () => agreedVersion;
export function setAgreedTerms(on: boolean, version: string) {
  const next = on ? version : '';
  if (next === agreedVersion) return;
  agreedVersion = next;
  announce();
}

// One shared answer for every checkbox and every button on the page: tick it once, every sign-in button unlocks.
export function useAgreedTerms(): string {
  const [value, setValue] = useState(agreedVersion);
  useEffect(() => {
    const fn = () => setValue(agreedVersion);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  return value;
}

export async function fetchTermsVersion(): Promise<string> {
  try {
    const res = await fetch('/api/terms');
    if (!res.ok) return TERMS_VERSION_FALLBACK;
    const body = await res.json() as { version?: unknown };
    return typeof body.version === 'string' && body.version ? body.version : TERMS_VERSION_FALLBACK;
  } catch { return TERMS_VERSION_FALLBACK; }
}

// What the server holds for the signed-in account: which version it agreed to, and whether that is the current one.
export async function myConsent(): Promise<{ version: string; agreed: boolean; at: number | null } | null> {
  try {
    const res = await fetch('/api/terms/consent');
    if (!res.ok) return null;
    const body = await res.json() as { version?: unknown; agreed?: unknown; at?: unknown };
    if (typeof body.version !== 'string') return null;
    return { version: body.version, agreed: body.agreed === true, at: typeof body.at === 'number' ? body.at : null };
  } catch { return null; }
}

export async function giveConsent(version: string): Promise<boolean> {
  try {
    const res = await fetch('/api/terms/consent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version }) });
    const body = await res.json().catch(() => ({})) as { ok?: unknown };
    return res.ok && body.ok === true;
  } catch { return false; }
}
