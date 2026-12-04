// Syncs exam progress to the server for students who made a profile (name + code). Fails soft: offline or no profile
// means progress simply stays in this browser. The device id is the same player id used by the leaderboard.
import { playerId, savedCode } from '../lib/leaderboardApi';
import { readProgress, saveProgressLocal, mergeProgress, type Progress } from './examProgress';

let timer = 0;
let busy = false;

const hasProfile = () => savedCode() !== '';

async function send(progress: Progress, replace = false): Promise<Progress | null> {
  try {
    const res = await fetch('/api/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ player: playerId(), progress, replace }) });
    if (!res.ok) return null;
    const data = await res.json() as { progress?: Progress };
    return data.progress ?? null;
  } catch { return null; }
}

// Called after every local save. Waits a moment so a burst of answers is one request.
export function schedulePush() {
  if (typeof window === 'undefined' || !hasProfile()) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { void pushNow(); }, 1500);
}

async function pushNow() {
  if (busy || !hasProfile()) return;
  busy = true;
  try { await send(readProgress()); } finally { busy = false; }
}

// "Reset progress": clears this device and the server copy.
export async function resetSyncedProgress() {
  window.clearTimeout(timer);
  if (hasProfile()) await send({}, true);
}

// On app start and after restoring a code: merge the server copy into this browser, then push the merged result back.
export async function pullAndMerge() {
  if (typeof window === 'undefined' || !hasProfile()) return;
  try {
    const res = await fetch(`/api/progress?player=${encodeURIComponent(playerId())}`);
    if (!res.ok) return;
    const data = await res.json() as { progress?: Progress };
    const local = readProgress();
    const merged = mergeProgress(local, data.progress ?? {});
    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      saveProgressLocal(merged);
      window.dispatchEvent(new Event('scilab-progress-changed'));
    }
    if (JSON.stringify(merged) !== JSON.stringify(data.progress ?? {})) await send(merged);
  } catch { /* offline: keep local progress */ }
}
