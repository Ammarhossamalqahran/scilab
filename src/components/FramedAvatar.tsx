import { useEffect, useId, useState, type ReactElement } from 'react';
import { Avatar } from '../data/avatars';
import { frameSpec, hueOf, type Metal } from '../data/frames';

// Original frame artwork "Celestial Sigil" (SVG, drawn for Mijharak, not based on any game's assets).
// Tier (1..6) follows the frame's metal and decoration: a turning star, rune ring, comets, halo and shards are added as the tier rises.
type Pal = { l: string; m: string; d: string; g: string; h: string };
const PAL: Record<Metal, Pal> = {
  iron: { l: '#e4e8ec', m: '#7d8791', d: '#262c33', g: '#9fb0c0', h: '#ffffff' },
  bronze: { l: '#ffd9b0', m: '#c27a38', d: '#4a230c', g: '#ff9a4d', h: '#fff1dc' },
  silver: { l: '#ffffff', m: '#a9b6c4', d: '#3a4654', g: '#cfe8ff', h: '#ffffff' },
  gold: { l: '#fff6bf', m: '#e3a912', d: '#5a3a00', g: '#ffd24a', h: '#fffbe0' },
  diamond: { l: '#f2feff', m: '#42bdf0', d: '#0e3f7a', g: '#6ef0ff', h: '#ffffff' },
  ruby: { l: '#ffd0da', m: '#d81c47', d: '#4d0618', g: '#ff4d78', h: '#ffe6ec' },
  emerald: { l: '#d4ffec', m: '#12b074', d: '#04412b', g: '#3dffb0', h: '#eafff6' },
  amethyst: { l: '#f6e8ff', m: '#9d52e6', d: '#2e0f52', g: '#d08cff', h: '#fbf3ff' },
};
const HOLE = 'M90 60 A30 30 0 1 0 30 60 A30 30 0 1 0 90 60Z';

function useReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const q = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!q) return;
    const on = () => setR(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on);
  }, []);
  return r;
}

export function FramedAvatar({ frame, id, photo, size = 36, full = false }: { frame: string; id?: string | null; photo?: string | null; size?: number; full?: boolean }) {
  const spec = frameSpec(frame); const p = PAL[spec.metal];
  const lv = spec.tier; // 1..7, each tier has its own colour and silhouette
  const reduced = useReducedMotion();
  // Low-end phones: only the big views (profile button, picker, showcase) move. Leaderboard rows (small) stay still and skip the blur glow.
  const animate = (full || size >= 44) && !reduced; const glow = full || size >= 44;
  const u = useId().replace(/:/g, ''); const S = Math.max(size, 40); const W = S * 1.7; const inner = W * 0.425; const off = (W - inner) / 2;
  const f = (n: string) => `url(#${n}${u})`;
  const grad = (n: string, c: Pal) => <linearGradient key={n} id={`${n}${u}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.h} /><stop offset=".18" stopColor={c.l} /><stop offset=".5" stopColor={c.m} /><stop offset=".78" stopColor={c.d} /><stop offset="1" stopColor={c.m} /></linearGradient>;
  const fx = glow ? { filter: f('b') } : {};
  const defs = <defs>
    {grad('m', p)}
    <linearGradient id={`s${u}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={p.d} /><stop offset=".5" stopColor={p.m} /><stop offset="1" stopColor={p.l} /></linearGradient>
    <radialGradient id={`o${u}`}><stop offset=".35" stopColor={p.g} stopOpacity="0" /><stop offset=".7" stopColor={p.g} stopOpacity=".5" /><stop offset="1" stopColor={p.g} stopOpacity="0" /></radialGradient>
    <radialGradient id={`j${u}`} cx=".35" cy=".3"><stop offset="0" stopColor="#fff" /><stop offset=".35" stopColor={p.g} /><stop offset="1" stopColor={p.d} /></radialGradient>
    {glow && <filter id={`b${u}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="x" /><feMerge><feMergeNode in="x" /><feMergeNode in="SourceGraphic" /></feMerge></filter>}
  </defs>;
  const ring = (r: number, w = 8) => <g>
    <circle cx="60" cy="60" r={r} fill="none" stroke={p.d} strokeWidth={w + 3} />
    <circle cx="60" cy="60" r={r} fill="none" stroke={f('m')} strokeWidth={w} />
    <circle cx="60" cy="60" r={r + w / 2 - 0.8} fill="none" stroke={p.h} strokeWidth=".8" opacity=".9" />
    <circle cx="60" cy="60" r={r - w / 2 + 0.8} fill="none" stroke={p.d} strokeWidth="1" />
    <circle cx="60" cy="60" r={r} fill="none" stroke={p.d} strokeWidth=".9" strokeDasharray="1.6 2.4" opacity=".7" />
  </g>;
  const gem = (x: number, y: number, r: number, k: string, rot = 0) => <g key={k} transform={`translate(${x} ${y}) rotate(${rot})`} {...fx}>
    <path d={`M0 ${-r * 1.15} L${r} 0 L0 ${r * 1.15} L${-r} 0Z`} fill={f('j')} stroke={p.d} strokeWidth="1.1" strokeLinejoin="round" />
    <path d={`M0 ${-r * 1.15} L${r * 0.45} 0 L0 ${r * 0.2}Z`} fill="#fff" opacity=".55" />
    <path d={`M${-r} 0 L0 ${r * 0.2} L0 ${r * 1.15}Z`} fill={p.d} opacity=".35" />
  </g>;
  const spin = (from: number, to: number, dur: number) => animate ? <animateTransform attributeName="transform" type="rotate" from={`${from} 60 60`} to={`${to} 60 60`} dur={`${dur}s`} repeatCount="indefinite" /> : null;
  const star = (r1: number, r2: number, n: number) => Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? r2 : r1; const a = (Math.PI / n) * i - Math.PI / 2; return `${i ? 'L' : 'M'}${(60 + Math.cos(a) * r).toFixed(1)} ${(60 + Math.sin(a) * r).toFixed(1)}`; }).join('') + 'Z';
  const feather = (len: number, wid: number) => `M0 0 C${len * 0.25} ${-wid} ${len * 0.75} ${-wid * 1.1} ${len} 0 C${len * 0.78} ${wid * 0.55} ${len * 0.3} ${wid * 0.7} 0 0Z`;
  const wing = (side: 1 | -1, rows: number, scale: number) => {
    const els: ReactElement[] = [];
    for (let r = rows - 1; r >= 0; r--) {
      const n = 4 + r; const base = 24 + r * 5;
      for (let i = 0; i < n; i++) {
        const ang = -62 + (i / (n - 1)) * 92 + r * 4; const len = (28 + (n - i) * 2.4 + (rows - r) * 5) * scale; const wid = (6.2 - r * 0.5) * scale;
        els.push(<g key={`${r}-${i}`} transform={`translate(60 60) scale(${side} 1) rotate(${ang}) translate(${base} 0)`}>
          <path d={feather(len, wid)} fill={f('m')} stroke={p.d} strokeWidth="1" strokeLinejoin="round" />
          <path d={`M2 0 L${len * 0.9} 0`} stroke={p.h} strokeWidth=".7" opacity=".8" />
        </g>);
      }
    }
    return <g>{els}</g>;
  };
  const crown = (h: number, pts: number, gemOn: boolean) => {
    const w = 10 + pts * 3; const step = (w * 2) / (pts * 2 - 2 || 1);
    let d = `M${-w} 9 L${-w - 2} ${-h * 0.45}`;
    for (let i = 0; i < pts; i++) { const x = -w + i * (w * 2) / (pts - 1); d += ` L${x} ${-h * (i % 2 === 0 || pts < 4 ? 1 : 0.7)}`; if (i < pts - 1) d += ` L${x + (w * 2) / (pts - 1) / 2} ${-h * 0.1}`; }
    d += ` L${w + 2} ${-h * 0.45} L${w} 9Z`; void step;
    return <g transform="translate(60 18)"><path d={d} fill={f('m')} stroke={p.d} strokeWidth="1.2" strokeLinejoin="round" /><rect x={-w} y="7" width={w * 2} height="4.5" rx="2" fill={f('m')} stroke={p.d} strokeWidth="1" />{gemOn && gem(0, 1, 3.2, 'crg')}</g>;
  };
  const starN = lv === 1 ? 0 : lv === 2 ? 4 : lv <= 4 ? 8 : 12;
  const starR = lv === 2 ? 44 : lv === 3 ? 47 : lv === 4 ? 54 : lv === 5 ? 44 : 46;
  const nGems = lv === 1 ? 0 : lv === 2 ? 1 : lv === 3 ? 3 : 4;
  const gemAt = [270, 90, 210, 330].slice(0, nGems);
  const pips = <g transform="translate(60 95)"><rect x={-(lv * 5 + 5)} y="-4.2" width={lv * 10 + 10} height="8.4" rx="4.2" fill={p.d} stroke={p.h} strokeWidth=".8" />{Array.from({ length: lv }, (_, i) => <circle key={i} cx={(i - (lv - 1) / 2) * 10} cy="0" r="2.7" fill={f('j')} />)}</g>;
  const art: ReactElement = <svg viewBox="0 0 120 120" width={W} height={W} style={{ position: 'absolute', inset: 0, overflow: 'visible', filter: hueOf(frame) ? `hue-rotate(${hueOf(frame)}deg)` : undefined }} aria-hidden="true">{defs}
    {lv >= 3 && <circle cx="60" cy="60" r="56" fill={f('o')} />}
    {starN > 0 && <g>{spin(0, 360, 40)}<path d={star(starR, 30, starN) + HOLE} fillRule="evenodd" fill={f('s')} stroke={p.d} strokeWidth="1.1" strokeLinejoin="round" opacity=".95" /></g>}
    {lv >= 4 && lv !== 5 && <path d={star(46, 30, 8) + HOLE} fillRule="evenodd" fill={f('m')} stroke={p.d} strokeWidth=".9" strokeLinejoin="round" transform="rotate(22.5 60 60)" />}
    {lv >= 3 && <g>{spin(360, 0, 24)}
      {Array.from({ length: 36 }, (_, i) => <line key={i} x1="60" y1={60 - 39} x2="60" y2={60 - (i % 3 === 0 ? 44 : 41.5)} stroke={i % 3 === 0 ? p.h : p.l} strokeWidth={i % 3 === 0 ? 1.2 : .8} transform={`rotate(${i * 10} 60 60)`} />)}</g>}
    {lv >= 5 && wing(1, lv === 5 ? 1 : lv === 6 ? 2 : 3, lv === 5 ? 1.2 : lv === 6 ? 1.15 : 1.25)}{lv >= 5 && wing(-1, lv === 5 ? 1 : lv === 6 ? 2 : 3, lv === 5 ? 1.2 : lv === 6 ? 1.15 : 1.25)}
    {ring(32, lv === 1 ? 6 : 8)}
    {lv >= 3 && Array.from({ length: lv >= 5 ? 2 : 1 }, (_, i) => <g key={i} transform={animate ? undefined : `rotate(${i * 180 + 40} 60 60)`}>{spin(i * 180, i * 180 + 360, 5 + i)}
      <path d="M60 14 C48 16 38 22 30 30 C42 23 52 19 60 18Z" fill={p.g} opacity=".55" /><circle cx="60" cy="15" r="3" fill={f('j')} stroke={p.d} strokeWidth=".8" {...fx} /></g>)}
    {lv >= 6 && <g><ellipse cx="60" cy="6" rx="21" ry="5.5" fill="none" stroke={p.d} strokeWidth="5" /><ellipse cx="60" cy="6" rx="21" ry="5.5" fill="none" stroke={f('m')} strokeWidth="3" /><ellipse cx="60" cy="6" rx="21" ry="5.5" fill="none" stroke={p.g} strokeWidth="1" opacity=".9" {...fx}>{animate && <animate attributeName="opacity" values=".9;.4;.9" dur="2s" repeatCount="indefinite" />}</ellipse></g>}
    {lv === 4 && crown(11, 3, false)}{lv === 6 && <g transform="translate(0 2)">{crown(14, 3, true)}</g>}{lv === 7 && crown(20, 5, true)}
    {gemAt.map((a, i) => { const r = (a * Math.PI) / 180; return gem(60 + Math.cos(r) * 32, 60 + Math.sin(r) * 32, lv >= 4 ? 4 : 3, 'g' + i); })}
    {lv >= 7 && [[22, 92], [98, 92], [8, 40], [112, 40]].map(([x, y], i) => <g key={i}>{gem(x, y, 3.6, 'sh' + i, 12)}{animate && <animate attributeName="opacity" values="1;.5;1" dur={`${2 + i * 0.4}s`} repeatCount="indefinite" />}</g>)}
    {pips}
  </svg>;
  return (
    <span className="framed-avatar" style={{ width: W, height: W, display: 'inline-block', position: 'relative', flex: 'none', verticalAlign: 'middle' }}>
      <span style={{ position: 'absolute', left: off, top: off, width: inner, height: inner, overflow: 'hidden', display: 'block', borderRadius: '50%' }}>
        <Avatar id={id} photo={photo} size={Math.round(inner)} className="framed-avatar-img" />
      </span>
      {art}
    </span>
  );
}
