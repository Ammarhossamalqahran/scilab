import { readStored, writeStored } from '../lib/sessionStore';

// A small daily goal kept on the device: how many slides the student answered today, and the target
// they set. It resets by itself on a new day. Nothing is sent anywhere; the push reminder that already
// exists is what actually reaches the phone.
export type Today = { date: string; count: number; goal: number };
const KEY = 'scilab-daily-goal';
const DEFAULT_GOAL = 10;

const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function readToday(): Today {
  const today = dayKey();
  try {
    const v = JSON.parse(readStored(KEY) || 'null') as Partial<Today> | null;
    if (!v || v.date !== today) return { date: today, count: 0, goal: typeof v?.goal === 'number' && v.goal > 0 ? v.goal : DEFAULT_GOAL };
    return { date: today, count: typeof v.count === 'number' && v.count > 0 ? v.count : 0, goal: typeof v.goal === 'number' && v.goal > 0 ? v.goal : DEFAULT_GOAL };
  } catch { return { date: today, count: 0, goal: DEFAULT_GOAL }; }
}

function write(next: Today) { writeStored(KEY, JSON.stringify(next)); return next; }

export function bumpToday(n = 1): Today {
  const today = readToday();
  return write({ ...today, count: today.count + n });
}

export function setGoal(goal: number): Today {
  const today = readToday();
  return write({ ...today, goal: Math.max(1, Math.min(100, Math.round(goal))) });
}

export const GOAL_CHOICES = [5, 10, 20, 30];
