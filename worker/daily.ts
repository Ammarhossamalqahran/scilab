import type { Env } from './types';

// The daily slide, for the Android app. A day's slide is one specimen case plus one labelled-schema
// structure, both taken from the deck that scripts/gen-daily-deck.mjs builds out of the same data
// modules the site imports. This file only does the day arithmetic and the two lookups: no content
// is written or invented here.
//
//   GET /api/daily/slide            today's slide, on the Cairo day
//   GET /api/daily/slide?date=...   one specific day (YYYY-MM-DD)
//   GET /api/daily/deck?days=30     a window of days, for offline caching in the app
//
// /api/daily (the old specimen-of-the-day id) is untouched and still served by content.ts.

type Option = { slug: string; ar: string; en: string };
type Reveal = {
  titleAr: string; titleEn: string;
  recognizeAr: string; recognizeEn: string | null;
  clinicalAr: string | null; clinicalEn: string | null;
  source: { title: string; url: string } | null;
};
type DeckSlide = {
  n: number; slug: string; image: string; thumb: string; section: string; kind: string;
  options: (Option & { right: boolean })[]; answer: number; reveal: Reveal;
};
type DeckStructure = {
  plate: string; plateN: number; plateAr: string; plateEn: string; section: string;
  id: string; ar: string; en: string; fnAr: string; fnEn: string | null; x: number; y: number;
};
type Deck = {
  version: number; epoch: string; epochDay: number; cycle: number; structureCycle: number;
  sections: Record<string, { ar: string; en: string }>;
  slides: DeckSlide[]; structures: DeckStructure[];
};

const MAX_DAYS = 120;
const DEFAULT_DAYS = 30;

// The deck is a build artifact that only changes when the Worker is deployed, so it is parsed once per
// isolate and kept. Parsing 1.5 MB on every request would burn the CPU budget for nothing.
let deckCache: Deck | null = null;

const headers = (cache: string) => ({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': cache,
  'access-control-allow-origin': '*',
});
const json = (body: unknown, status = 200, cache = 'public, max-age=300, s-maxage=600') =>
  new Response(JSON.stringify(body), { status, headers: headers(cache) });
const error = (what: string, status: number) => new Response(JSON.stringify({ error: what }), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

async function loadDeck(env: Env, origin: string): Promise<Deck | null> {
  if (deckCache) return deckCache;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/api/daily-deck.json', origin).toString()));
    if (!res.ok) return null;
    deckCache = JSON.parse(await res.text()) as Deck;
    return deckCache;
  } catch { return null; }
}

// The site's own day number: the Cairo calendar day counted from the Unix epoch. /api/daily uses the
// same arithmetic, so a date means the same day on the web page and in the app.
function cairoToday(now = Date.now()): string {
  return new Date(now).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}
function dayNumberOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
const isoOfDay = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);
const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));

const mod = (value: number, size: number) => ((value % size) + size) % size;

// One day's slide, in the shape the app draws. The image is made absolute so the app does not have to
// know the origin; the deck keeps it relative, so a cached copy can be pointed at bundled files.
function daySlide(deck: Deck, day: number, origin: string) {
  const slide = deck.slides[mod(day - deck.epochDay, deck.slides.length)];
  const structure = deck.structures[mod(day - deck.epochDay, deck.structures.length)];
  const section = deck.sections[slide.section] ?? { ar: slide.section, en: slide.section };
  return {
    date: isoOfDay(day),
    day,
    n: slide.n,
    cycle: deck.slides.length,
    askAr: 'إيه اللي في الصورة؟',
    askEn: 'What is in this picture?',
    image: new URL(slide.image, origin).toString(),
    thumb: new URL(slide.thumb, origin).toString(),
    section: slide.section,
    sectionAr: section.ar,
    sectionEn: section.en,
    options: slide.options.map(({ slug, ar, en }) => ({ slug, ar, en })),
    answer: slide.answer,
    reveal: slide.reveal,
    structure,
  };
}

import { hiddenSlugs } from './hidden';

export async function handleDailySlide(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return error('method_not_allowed', 405);
  const deck = await loadDeck(env, url.origin);
  if (!deck || !deck.slides.length) return error('not_built', 503);

  const wanted = (url.searchParams.get('date') ?? '').trim();
  if (wanted && !isIsoDate(wanted)) return error('bad_date', 400);
  let day = dayNumberOf(wanted || cairoToday());
  // A hidden specimen is never the day's slide: walk forward until the slide's answer is one we show.
  if (env.DB) {
    const hidden = await hiddenSlugs(env.DB, 'specimen');
    for (let i = 0; i < 60; i += 1) {
      const slide = daySlide(deck, day, url.origin);
      if (!hidden.has(slide.answer)) break;
      day += 1;
    }
  }
  return json(daySlide(deck, day, url.origin));
}

export async function handleDailyDeck(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return error('method_not_allowed', 405);
  const deck = await loadDeck(env, url.origin);
  if (!deck || !deck.slides.length) return error('not_built', 503);

  const from = (url.searchParams.get('from') ?? '').trim();
  if (from && !isIsoDate(from)) return error('bad_date', 400);
  const rawDays = Number(url.searchParams.get('days'));
  const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(Math.floor(rawDays), MAX_DAYS) : DEFAULT_DAYS;
  const start = dayNumberOf(from || cairoToday());
  const entries = [];
  for (let i = 0; i < days; i += 1) entries.push(daySlide(deck, start + i, url.origin));
  return json({
    version: deck.version,
    epoch: deck.epoch,
    epochDay: deck.epochDay,
    cycle: deck.slides.length,
    structureCycle: deck.structures.length,
    from: isoOfDay(start),
    days,
    entries,
  }, 200, 'public, max-age=1800, s-maxage=3600');
}
