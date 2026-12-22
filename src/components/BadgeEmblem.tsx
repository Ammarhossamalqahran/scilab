import { usePreferences } from '../app/PreferencesContext';

// Badge art for the challenge page. The row used to draw a text glyph (◉ ★ ♛ ▲ ● ▤ ✎) and, for a badge
// that was not earned yet, a "·" inside a dashed card, so every locked badge looked like the same dot.
// These are drawn as small medallions in the same metal palette as the profile's avatar frames, and a
// badge that is not earned yet shows a padlock instead of its emblem.
type Metal = { ring: string; face: string; ink: string };

const EARNED: Record<string, Metal> = {
  first: { ring: '#7bdec3', face: '#123027', ink: '#d9fff2' },
  score100: { ring: '#e3a912', face: '#2b2005', ink: '#fff2c4' },
  doctor: { ring: '#d81c47', face: '#2d0710', ink: '#ffd8e0' },
  streak8: { ring: '#ff9a4d', face: '#2d1405', ink: '#ffe3c9' },
  games10: { ring: '#42bdf0', face: '#062634', ink: '#d6f5ff' },
  cards20: { ring: '#9d52e6', face: '#1d0b30', ink: '#f0dcff' },
  exam50: { ring: '#8fbf6a', face: '#14210e', ink: '#e6f7d8' },
};
const LOCKED: Metal = { ring: 'currentColor', face: 'transparent', ink: 'currentColor' };

function Glyph({ id, ink }: { id: string; ink: string }) {
  const stroke = { stroke: ink, strokeWidth: 1.9, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (id) {
    case 'first': // one slide under the lens
      return <g {...stroke}><rect x="9" y="11" width="14" height="10" rx="1.6" /><circle cx="16" cy="16" r="2.6" /><path d="M6 24h20" /></g>;
    case 'score100': // a star
      return <path d="M16 6.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L6.5 13.4l6.6-.9z" fill={ink} />;
    case 'doctor': // a crown
      return <g {...stroke}><path d="M7 20l-1-9 5 3 5-6 5 6 5-3-1 9z" /><path d="M7.5 23h17" /></g>;
    case 'streak8': // a flame
      return <path d="M16 6c4 5 6 7 6 11a6 6 0 0 1-12 0c0-2 1-3.4 2.5-5 .4 1.6 1.2 2.3 2 2.3 1.4 0 1.6-2 1.5-8.3z" fill={ink} />;
    case 'games10': // a dial of dots
      return <g fill={ink}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (Math.PI / 4) * i; return <circle key={i} cx={16 + Math.cos(a) * 8} cy={16 + Math.sin(a) * 8} r="1.9" />; })}<circle cx="16" cy="16" r="2.6" /></g>;
    case 'cards20': // two stacked cards
      return <g {...stroke}><rect x="7" y="10" width="13" height="16" rx="1.6" /><path d="M11 7h13v16" /><path d="M10.5 16h6" /></g>;
    case 'exam50': // a pencil and a tick
      return <g {...stroke}><path d="M8 24l3-6 9-9 3 3-9 9z" /><path d="M20 9l3 3" /><path d="M6 26l2.4-.6" /></g>;
    default:
      return <circle cx="16" cy="16" r="7" {...stroke} />;
  }
}

function Lock({ ink }: { ink: string }) {
  return (
    <g className="badge-emblem-lock" transform="translate(19 19) scale(.62)">
      <rect x="1.5" y="8" width="15" height="12" rx="2.4" fill="none" stroke={ink} strokeWidth="2.6" />
      <path d="M5 8V6a4 4 0 0 1 8 0v2" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="9" cy="14" r="1.5" fill={ink} />
    </g>
  );
}

export function BadgeEmblem({ id, earned }: { id: string; earned: boolean }) {
  const { theme } = usePreferences();
  const metal = earned ? (EARNED[id] ?? EARNED.first) : LOCKED;
  const lockedInk = theme === 'dark' ? '#8d9a90' : '#6d7a70';
  const ink = earned ? metal.ink : lockedInk;
  const ring = earned ? metal.ring : lockedInk;
  return (
    <svg className={`badge-emblem${earned ? ' is-earned' : ' is-locked'}`} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill={earned ? metal.face : 'none'} stroke={ring} strokeWidth={earned ? 2.2 : 1.6} strokeDasharray={earned ? undefined : '3 3'} />
      {earned && <circle cx="16" cy="16" r="11.2" fill="none" stroke={ring} strokeWidth=".8" opacity=".45" />}
      {earned ? <Glyph id={id} ink={ink} /> : <Lock ink={ink} />}
    </svg>
  );
}
