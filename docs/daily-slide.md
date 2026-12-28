# The daily slide (app contract)

What a student gets, what the server returns, and how the app keeps it readable with no network.

## What it is

One card a day, about a minute:

1. **A photograph** from the site's own specimen library, with no name on it.
2. **Four Arabic titles.** One is right. The three wrong ones are the site's closest look-alikes for
   that specimen, so the choice is a real distinction, not a giveaway.
3. **The reveal.** The recognition note the site already carries for that slide (what actually
   distinguishes it), the clinical point where the site has one, and the source it came from.
4. **A structure of the day.** One pin from one labelled schema: its Arabic name and what it does.

Nothing on the card is generated at request time. The whole deck is built from the site's data
modules when the site is built, so the card, the specimen page and the exam can never disagree.

### Why it is not the specimen page

The specimen page is reference: title, description, every fact, related slides, photo credit. You
read it to learn something new. The daily slide hides the title and asks first, then teaches the one
thing that separates this slide from the ones it looks like. Same content, opposite direction.

### Why it is not the exam

The exam is a timed paper of ten questions from a bank, scored, with no teaching note afterwards.
The daily slide is one question, no timer, the same question for everyone that day, and it always
ends with the note that explains the difference. The exam measures; the daily slide teaches.

### The rotation

- **863 specimen cases**, then the cycle starts again (863 days, about 2 years 4 months).
- **658 schema structures**, on their own rotation.
- The two rotations are independent, so the pair (case + structure) does not repeat for
  `lcm(863, 658)` = 567,854 days.

Day 0 is **2026-12-29**. A date always maps to the same card, on the server and in the app:

```
dayNumber  = floor(Date.UTC(y, m - 1, d) / 86400000)      // the calendar date, in Cairo
slideIndex = mod(dayNumber - epochDay, 863)               // epochDay = 20816
structIndex= mod(dayNumber - epochDay, 658)
```

Cases are dealt out by department, so two mornings in a row are not the same subject. The order is
seeded and fixed at build time: a rebuild does not reshuffle what students have already seen.

## Endpoints

Both are read-only `GET`, CORS-open, and sit beside `/api/daily`, which is unchanged.

### `GET /api/daily/slide[?date=YYYY-MM-DD]`

Today's card, on the Cairo calendar day, or the card for a given date (past dates work, which is how
a history screen can show the days already missed).

```json
{
  "date": "2026-12-29",
  "day": 20816,
  "n": 1,
  "cycle": 863,
  "askAr": "إيه اللي في الصورة؟",
  "askEn": "What is in this picture?",
  "image": "https://mijharak.amarhossam0000.workers.dev/specimens/mitosis-in-onion-root-metaphase.webp",
  "thumb": "https://mijharak.amarhossam0000.workers.dev/specimens/thumbs/mitosis-in-onion-root-metaphase.webp",
  "section": "genetics",
  "sectionAr": "الانقسام الخلوي والوراثة",
  "sectionEn": "Cell division & genetics",
  "options": [
    { "slug": "mitosis-in-onion-root-metaphase", "ar": "الانقسام الخيطي في جذر البصل، الطور الاستوائي", "en": "Mitosis in onion root, metaphase" },
    { "slug": "metaphase-onion-root-tip-261-04", "ar": "طور استوائي (طرف جذر البصل)", "en": "Metaphase (onion root tip) · Pressed; meristem of root; onion" },
    { "slug": "chromatin-fibres-261-19", "ar": "ألياف الكروماتين", "en": "Chromatin fibres · Mitosis; Xenopus egg" },
    { "slug": "cultured-cells-261-20", "ar": "خلايا مزروعة", "en": "Cultured cells · Fibroblasts (metaphase, anaphase)" }
  ],
  "answer": 0,
  "reveal": {
    "titleAr": "الانقسام الخيطي في جذر البصل، الطور الاستوائي",
    "titleEn": "Mitosis in onion root, metaphase",
    "recognizeAr": "في الطور الاستوائي (metaphase) الكروموسومات كلها بتصطف على اللوحة الاستوائية في منتصف الخلية…",
    "recognizeEn": "In metaphase the chromosomes have all lined up at the metaphase plate…",
    "clinicalAr": null,
    "clinicalEn": null,
    "source": { "title": "NCBI StatPearls: Genetics, Mitosis", "url": "https://www.ncbi.nlm.nih.gov/books/NBK482449/" }
  },
  "structure": {
    "plate": "schema-monocot-stem",
    "plateN": 34,
    "plateAr": "ساق ذات فلقة، مقطع عرضي",
    "plateEn": "Monocot stem, cross-section",
    "section": "botany",
    "id": "vascular-bundle",
    "ar": "حزمة وعائية",
    "en": "Vascular bundle",
    "fnAr": "الخشب واللحاء يسيران معا.",
    "fnEn": "Xylem and phloem travel together.",
    "x": 47,
    "y": 52
  }
}
```

Field notes:

- `answer` is the index of the right option in `options`. The options themselves carry no right flag.
- `clinicalAr` is `null` on the days the site has no clinical point for that slide (129 of the 863
  cases have one). Show the reveal without that block; do not substitute a line of your own.
- `structure.x` / `structure.y` are percentages on the plate, the same coordinates the site's plate
  view uses. They are there so the card can draw the pin if the app already has that plate.
- `source` is the site's citation for the recognition note. Show it on the reveal; it is the reason
  the Arabic sentence can be trusted.
- Errors: `400 bad_date` for a malformed `date`, `405` for anything but GET/HEAD, `503 not_built` if
  the deck is missing from the deployment.

### `GET /api/daily/deck[?from=YYYY-MM-DD&days=N]`

A window of cards, for caching. `days` defaults to 30 and is capped at 120. Each entry is exactly the
object above.

```json
{ "version": 1, "epoch": "2026-12-29", "epochDay": 20816, "cycle": 863,
  "structureCycle": 658, "from": "2026-12-29", "days": 30, "entries": [ … ] }
```

## Offline

The card is readable with no network if the app does two things:

1. **Keep the last window.** On any successful fetch, store the response and the window it covered.
   Ask for 30 days ahead; that is about 50 KB of JSON and, with `thumb`, about 90 KB of images.
2. **Compute the day locally.** The app already knows the date. `mod(dayNumber - epochDay, 863)` gives
   the right card without asking the server, so a day opened in airplane mode shows the same card as
   the same day online. If the app would rather never depend on a window at all, download the whole
   deck once from `/api/daily-deck.json` (1.5 MB raw, about 400 KB gzipped) and slice it locally with
   the same two formulas: `slides` is the case list, `structures` the plate list.

What the app still has to own: the streak, the answered/unanswered state per date, and the decision
to show the reveal only after a tap. None of that is in the API, and none of it needs to be.

## Files

- `scripts/gen-daily-deck.mjs` builds `public/api/daily-deck.json` during `npm run build`.
- `worker/daily.ts` serves both endpoints; `worker/index.ts` routes them.
- The deck holds only data that already exists in `src/data/*`: a slide is dropped, never padded,
  when the site has no photo, no Arabic recognition note, or fewer than three look-alikes.
