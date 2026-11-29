# Books & movies overview — work plan

Status: **shipped**.

## Goal

As movie and book libraries grow, the flat list gets overwhelming. Give **Movies** and **Books** the same kind of **overview → drill-in → all** landing the MTG collection already has, so browsing starts from a summary of meaningful buckets instead of every title at once.

Years stay a **sort** on title lists. They are **not** the overview’s primary buckets.

## Why not years

MTG’s overview works because **sets** are real collection units (completion, drill-in, checklist). Release/publication year is a weak analogue: many thin years, a few crowded ones, and it is not how people usually think about a household shelf. Year is already available as catalog sort (`title` | `year` | `added`) and should stay that way.

## Product decisions (locked)

| Topic | Decision |
| --- | --- |
| Scope | **Movies** and **Books** tabs only (MTG overview unchanged) |
| Pattern | Mirror MTG collection: **overview** → bucket list → **All** escape hatch, with header back to overview |
| Movies primary bucket | **Genre** (from TMDb genres already stored on each movie) |
| Books primary bucket | **Author** (from Open Library authors already stored on each book) |
| Years | Sort only — no year/decade tiles on the overview |
| Multi-value membership | A title appears in **every** matching bucket (same idea as MTG color identity matching more than one mana color) |
| Missing metadata | Empty author list or empty genres → a single **Unknown** bucket |
| Existing list UX | Grid/list layout, availability filter (when lending is on), and sort still apply on bucket and **All** screens |

## Proposed UX

### Shared shape (per tab)

1. Opening **Movies** or **Books** lands on an **overview** (not the full title grid).
2. Header shows light totals (e.g. title count · bucket count).
3. Overview is a scrollable grid/list of **bucket tiles** (genre or author) with a count.
4. Tap a tile → that bucket’s titles (current `MovieResults` / `BookResults`, filtered).
5. An **All movies** / **All books** control (like MTG **All cards**) opens the ungrouped library.
6. Search on overview filters **bucket names**; Enter with a non-empty query jumps to **All** and keeps the query (same as MTG). Search on a bucket or **All** keeps today’s title search.
7. Leaving the tab resets to overview (same habit as MTG collection when switching away).

### Movies

- Overview tiles = distinct genres present in the household library.
- Drill-in shows movies that include that genre.
- Sort / layout / availability filters behave as they do today once inside a genre or **All**.

### Books

- Overview tiles = distinct authors present in the household library.
- Drill-in shows books that list that author.
- Same list chrome and filters as today once inside an author or **All**.

## Technical approach

Reuse the MTG collection screen machine rather than inventing a second navigation model:

1. **Screen state** on `app/(app)/index.tsx` — per catalog tab, `overview | bucket | all`, plus `activeBucketKey` (genre name or normalized author string). Reset when leaving the tab.
2. **Pure helpers** (unit-tested) in `lib/catalogOverview.ts`:
   - Summarize genres from movies / authors from books.
   - Normalize author strings for grouping (trim + case-fold; first-seen spelling as label).
   - Count titles per bucket with multi-membership.
   - Filter summaries by overview search query.
3. **UI** — `CatalogOverview` parallel to `MtgCollectionOverview` (totals + tile grid + open-all). Keep `MovieResults` / `BookResults` for bucket and all screens.
4. **Data** — no schema change; use existing `movies.genres` and `books.authors`.
5. **Prefs** — keep layout/sort/availability on the drilled lists; overview itself does not need a new sort pref for v1.

Out of scope for the first cut: year/decade overview tiles, format chips as primary buckets, cross-tab “recently added” hubs, changing TMDb/Open Library ingest.

## Implementation checklist

- [x] `catalogOverview` helpers + unit tests (genre/author summarize, multi-membership, Unknown, search filter)
- [x] Movies tab: overview / genre / all screen state + header back
- [x] Books tab: overview / author / all screen state + header back
- [x] Overview UI (totals, tiles, All escape hatch)
- [x] Wire search placeholders and filters so overview vs bucket vs all behave clearly
- [x] Reset to overview when switching away from the tab
- [x] README Planned entry moved to Features

## Resolved when coding

- Overview search: filter tiles live; Enter with text → All movies/books keeping the query (MTG parity).
- Bucket tile order: alphabetical by label.
- Overview totals and tile counts always use the full library; availability applies only on bucket and All screens.
- Author normalization: trim + case-fold only; display the first-seen spelling.
- Dense Unknown bucket: no refresh nudge in v1.
