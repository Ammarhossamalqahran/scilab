// Reads and writes that keep working for this page load when the browser refuses to store anything
// (private mode, storage blocked). The value lives in memory instead of being lost, so a restored
// player keeps their name and code until the page is closed. A normal browser is unchanged:
// localStorage still wins whenever it works.
const memory = new Map<string, string>();

export function readStored(key: string): string {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch { /* memory only */ }
  return memory.get(key) ?? '';
}

// Returns true when the value really reached localStorage, so callers can tell a durable save from a
// session-only one.
export function writeStored(key: string, value: string | null): boolean {
  if (value === null) memory.delete(key); else memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value);
    return true;
  } catch { return false; }
}
