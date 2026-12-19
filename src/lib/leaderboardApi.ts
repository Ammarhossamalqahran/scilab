import { getAdminSession } from './adminSession';
import { readStored, writeStored } from './sessionStore';
// Talks to the /api leaderboard Worker. Every call fails soft: if the API or database is not there
// (local preview, offline, not set up yet) the game still works and the leaderboard is just hidden.
export type Entry = { nick: string; score: number; owner?: number | null; avatar?: string | null; frame?: string | null; photo?: string | null };
const playerKey = 'scilab-player-id';
const nickKey = 'scilab-nickname';

// One id for the whole page load when the browser will not store it (private mode, storage blocked).
// Without this every call made a fresh id, so a signup, a score and a restore each landed on a
// different player and nothing the student did stayed together.
export function playerId(): string {
  const stored = readStored(playerKey);
  if (/^[0-9a-f-]{36}$/.test(stored)) return stored;
  const id = crypto.randomUUID();
  writeStored(playerKey, id);
  return id;
}
export function savedNick(): string { return readStored(nickKey); }
export function saveNick(nick: string) { writeStored(nickKey, nick); changed(); }
const avatarKey = 'scilab-avatar';
const codeKey = 'scilab-code';
// Tells the profile button and dialog to re-read the saved profile.
export const changed = () => { try { window.dispatchEvent(new Event('scilab-profile-changed')); } catch { /* ignored */ } };
export function savedAvatar(): string { return readStored(avatarKey); }
export function saveAvatar(id: string) { writeStored(avatarKey, id); changed(); }
// The personal code is kept on this device so the profile can show it again (the server only keeps a hash).
export function savedCode(): string { return readStored(codeKey); }
export function saveCode(code: string) { writeStored(codeKey, code); changed(); }

async function call(path: string, init?: RequestInit, extra?: Record<string, string>) {
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...extra } });
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

export type Mode = 'sprint60' | 'tf' | 'dept' | 'survival';
export async function startTicket(mode: Mode = 'sprint60'): Promise<string | null> {
  try { const r = await call('/api/game/start', { method: 'POST', body: JSON.stringify({ mode }) }); return r.ok && typeof r.data.ticket === 'string' ? r.data.ticket : null; } catch { return null; }
}
export async function fetchBoard(period: 'week' | 'all', mode: Mode = 'sprint60'): Promise<Entry[] | null> {
  // The board is one block of a page, not the page: a failure here is shown inside the block with a
  // retry (see components/LeaderboardBoard.tsx), so it must not go through apiFetch, which hands the
  // failure to the full-screen error page. null means "could not load".
  try {
    const res = await fetch(`/api/leaderboard?period=${period}&mode=${mode}`, { headers: { 'content-type': 'application/json' } });
    const data = await res.json().catch(() => ({})) as Record<string, unknown>;
    return res.ok && Array.isArray(data.entries) ? (data.entries as Entry[]) : null;
  } catch { return null; }
}
export type SubmitResult = { ok: true; weekRank: number | null } | { ok: false; reason: 'nick_taken' | 'bad_nick' | 'rate_limited' | 'other' };
export async function submitScore(ticket: string, nick: string, score: number, correct: number, streak: number): Promise<SubmitResult> {
  try {
    const r = await call('/api/score', { method: 'POST', body: JSON.stringify({ ticket, player: playerId(), nick, score, correct, streak }) });
    if (r.ok) return { ok: true, weekRank: typeof r.data.weekRank === 'number' ? r.data.weekRank : null };
    const e = r.data.error;
    return { ok: false, reason: e === 'nick_taken' || e === 'bad_nick' || e === 'rate_limited' ? e : 'other' };
  } catch { return { ok: false, reason: 'other' }; }
}

export const NICK_OK = /^[\p{L}\p{N}][\p{L}\p{N} _\-.]{1,15}$/u;
// 'free' | 'taken' | 'unknown' (API unreachable: accept the name, the server checks again when a score is posted).
export async function checkNick(nick: string): Promise<'free' | 'taken' | 'unknown'> {
  try {
    const r = await call(`/api/nick?n=${encodeURIComponent(nick)}&player=${playerId()}`);
    if (!r.ok) return 'unknown';
    return r.data.available ? 'free' : 'taken';
  } catch { return 'unknown'; }
}

// code is null when the player already had one: the server keeps the first code, so there is nothing
// new to show and the code they saved stays valid. rotate asks for a new code on purpose.
// nick is the name the player row holds now; when kept is true and it differs from the typed name the
// screen has to say so instead of showing one name while the code hands back another.
export type CodeResult = { ok: true; code: string | null; kept: boolean; nick: string } | { ok: false; reason: 'nick_taken' | 'bad_nick' | 'rate_limited' | 'other' };
// Registers the name on the server (if new) and returns a personal recovery code, shown once.
export async function createCode(nick: string, avatar?: string, opts?: { rotate?: boolean }): Promise<CodeResult> {
  try {
    const r = await call('/api/code/create', { method: 'POST', body: JSON.stringify({ player: playerId(), nick, avatar: avatar || undefined, rotate: opts?.rotate || undefined }) });
    if (r.ok && typeof r.data.code === 'string') { saveCode(r.data.code); return { ok: true, code: r.data.code, kept: false, nick: typeof r.data.nick === 'string' ? r.data.nick : nick }; }
    if (r.ok && r.data.kept === true) return { ok: true, code: null, kept: true, nick: typeof r.data.nick === 'string' ? r.data.nick : nick };
    const e = r.data.error;
    return { ok: false, reason: e === 'nick_taken' || e === 'bad_nick' || e === 'rate_limited' ? e : 'other' };
  } catch { return { ok: false, reason: 'other' }; }
}
// persisted is false when the browser refused storage: the player is signed in for this page load only,
// so the caller must not reload the page (a reload would drop the identity it just restored).
export type RestoreResult = { ok: true; nick: string; persisted: boolean } | { ok: false; reason: 'bad_code' | 'rate_limited' | 'other' };
// Puts this device on the player the code belongs to (name, scores, pending winner message).
export async function restoreCode(code: string): Promise<RestoreResult> {
  try {
    const r = await call('/api/code/restore', { method: 'POST', body: JSON.stringify({ code }) });
    if (r.ok && typeof r.data.player === 'string' && typeof r.data.nick === 'string') {
      const persisted = writeStored(playerKey, r.data.player);
      saveNick(r.data.nick);
      saveCode(code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(.{5})$/, '$1-$2'));
      if (typeof r.data.avatar === 'string') saveAvatar(r.data.avatar);
      return { ok: true, nick: r.data.nick, persisted };
    }
    return { ok: false, reason: r.data.error === 'bad_code' ? 'bad_code' : r.data.error === 'rate_limited' ? 'rate_limited' : 'other' };
  } catch { return { ok: false, reason: 'other' }; }
}

export type ProfileResult = { ok: true; nick: string } | { ok: false; reason: 'nick_taken' | 'bad_nick' | 'no_profile' | 'rate_limited' | 'other' };
// Change the name and/or avatar of this player on the server.
export async function updateProfile(patch: { nick?: string; avatar?: string; frame?: string }): Promise<ProfileResult> {
  try {
    const r = await call('/api/profile', { method: 'POST', body: JSON.stringify({ player: playerId(), ...patch }) });
    if (r.ok) return { ok: true, nick: typeof r.data.nick === 'string' ? r.data.nick : patch.nick ?? '' };
    const e = r.data.error;
    return { ok: false, reason: e === 'nick_taken' || e === 'bad_nick' || e === 'no_profile' || e === 'rate_limited' ? e : 'other' };
  } catch { return { ok: false, reason: 'other' }; }
}

// ---- Profile photo ----
const photoKey = 'scilab-photo';
export type PhotoStatus = 'none' | 'pending' | 'approved' | 'rejected';
export function savedPhoto(): { image: string; status: PhotoStatus } | null {
  try { const v = JSON.parse(window.localStorage.getItem(photoKey) ?? 'null') as { image?: string; status?: PhotoStatus } | null; return v?.status ? { image: v.image ?? '', status: v.status } : null; } catch { return null; }
}
function savePhoto(v: { image: string; status: PhotoStatus } | null) {
  try { if (v) window.localStorage.setItem(photoKey, JSON.stringify(v)); else window.localStorage.removeItem(photoKey); } catch { /* session only */ }
  changed();
}
export const photoUrl = (pub?: string | null) => (pub ? `/api/photo/pub/${pub}` : null);

// Shrinks any picture to a 128x128 square JPEG in the browser (the server accepts nothing bigger).
export async function resizeToJpeg(file: File): Promise<string | null> {
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type) || file.size > 15_000_000) return null;
  try {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height);
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d'); if (!g) return null;
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
    g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 128, 128);
    for (const q of [0.82, 0.7, 0.55]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 52_000) return u; }
    return null;
  } catch { return null; }
}
// The owner's live session (if this device has one) lets the server approve the owner's own photo at once.
const ownerHeader = (): Record<string, string> => { const t = getAdminSession(); return t ? { 'x-owner-session': t } : {}; };
export type PhotoResult = { ok: true } | { ok: false; reason: 'bad_image' | 'no_profile' | 'rate_limited' | 'other' };
export async function uploadPhoto(image: string): Promise<PhotoResult> {
  try {
    const r = await call('/api/photo', { method: 'POST', body: JSON.stringify({ player: playerId(), image }) }, ownerHeader());
    if (r.ok) { savePhoto({ image, status: r.data.status === 'approved' ? 'approved' : 'pending' }); return { ok: true }; }
    const e = r.data.error;
    return { ok: false, reason: e === 'bad_image' || e === 'no_profile' || e === 'rate_limited' ? e : 'other' };
  } catch { return { ok: false, reason: 'other' }; }
}
export async function removePhoto(): Promise<boolean> {
  try { const r = await call('/api/photo', { method: 'POST', body: JSON.stringify({ player: playerId(), remove: true }) }); if (r.ok) savePhoto(null); return r.ok; } catch { return false; }
}
// Re-read this player's photo and status from the server (it may have been approved, or restored on a new device).
export async function refreshPhoto(): Promise<void> {
  try {
    const r = await call(`/api/photo/mine?player=${playerId()}`, undefined, ownerHeader());
    if (!r.ok) return;
    const status = r.data.status as PhotoStatus;
    // 'none' never wipes the local copy: it can race with an upload that just finished.
    if (status === 'none') return;
    if (status === 'rejected' || typeof r.data.image !== 'string') savePhoto({ image: '', status: 'rejected' });
    else savePhoto({ image: r.data.image, status });
  } catch { /* offline */ }
}

// Tells the server this player visited today (the server decides the day). Streak frames come from these server-recorded days.
export async function reportVisit(): Promise<{ streak: number; best: number; earned: string[] } | null> {
  try {
    const r = await fetch('/api/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ player: playerId() }) });
    if (!r.ok) return null;
    const d = await r.json() as { streak?: number; best?: number; earned?: string[] };
    return typeof d.streak === 'number' && typeof d.best === 'number' && Array.isArray(d.earned) ? { streak: d.streak, best: d.best, earned: d.earned } : null;
  } catch { return null; }
}
