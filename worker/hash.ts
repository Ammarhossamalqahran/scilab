import type { D1Database } from './types';

// Salted SHA-256 of a value that must not be stored in the clear (a Google account id). The salt lives
// in the kv table so the same account always hashes the same way, and the stored value is useless on
// its own.
async function salt(db: D1Database): Promise<string> {
  const row = await db.prepare("SELECT v FROM kv WHERE k = 'codesalt'").first<{ v: string }>();
  if (row) return row.v;
  const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await db.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
  await db.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('codesalt', ?)").bind(fresh).run();
  return (await db.prepare("SELECT v FROM kv WHERE k = 'codesalt'").first<{ v: string }>())!.v;
}

export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
export async function hashCode(db: D1Database, code: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await salt(db)}:${normalizeCode(code)}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
