import type { D1Database } from './types';

// Names that belong to the site's owner and its doctors. They are not reserved by string alone: the
// check lets the owner keep them (players.owner is tied to his Google identity), and refuses everyone
// else, so nobody can post a score or rename themselves into his name.
const RESERVED = ['owner', 'admin', 'mijharak', 'مجهرك', 'مجهرك:'];

export async function isReservedNick(db: D1Database, nickLc: string): Promise<boolean> {
  if (RESERVED.includes(nickLc)) return true;
  // A doctor's exam account name is reserved too, taken from the exam accounts that have the doctor role.
  const doctor = await db.prepare("SELECT 1 AS x FROM exam_accounts WHERE role = 'doctor' AND lower(email) LIKE ? LIMIT 1").bind(`${nickLc}@%`).first<{ x: number }>().catch(() => null);
  return !!doctor;
}

// True when this player is the owner (players.owner = 1), which only his own Google sign-in sets.
export async function isOwner(db: D1Database, player: string): Promise<boolean> {
  const row = await db.prepare('SELECT owner FROM players WHERE id = ?').bind(player).first<{ owner: number | null }>();
  return row?.owner === 1;
}

export async function nickBlocked(db: D1Database, player: string, nickLc: string): Promise<boolean> {
  if (!(await isReservedNick(db, nickLc))) return false;
  return !(await isOwner(db, player));
}
