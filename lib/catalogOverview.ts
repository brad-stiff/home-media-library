export const UNKNOWN_BUCKET = '__unknown__';

export type BucketSummary = {
  key: string;
  label: string;
  count: number;
};

type GenreTitle = { genres: readonly string[] };
type AuthorTitle = { authors: readonly string[] };

/** Trim + case-fold for author grouping. Display label stays the first-seen spelling. */
export function normalizeAuthorKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function sortBuckets(buckets: BucketSummary[]): BucketSummary[] {
  return [...buckets].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}

export function summarizeMovieGenres(movies: readonly GenreTitle[]): BucketSummary[] {
  const groups = new Map<string, { label: string; count: number }>();

  for (const movie of movies) {
    const genres = movie.genres.map((genre) => genre.trim()).filter(Boolean);
    if (genres.length === 0) {
      const existing = groups.get(UNKNOWN_BUCKET);
      if (existing) existing.count += 1;
      else groups.set(UNKNOWN_BUCKET, { label: 'Unknown', count: 1 });
      continue;
    }
    for (const genre of genres) {
      const existing = groups.get(genre);
      if (existing) existing.count += 1;
      else groups.set(genre, { label: genre, count: 1 });
    }
  }

  return sortBuckets(
    [...groups.entries()].map(([key, group]) => ({ key, label: group.label, count: group.count })),
  );
}

export function summarizeBookAuthors(books: readonly AuthorTitle[]): BucketSummary[] {
  const groups = new Map<string, { label: string; count: number }>();

  for (const book of books) {
    const authors = book.authors.map((author) => author.trim()).filter(Boolean);
    if (authors.length === 0) {
      const existing = groups.get(UNKNOWN_BUCKET);
      if (existing) existing.count += 1;
      else groups.set(UNKNOWN_BUCKET, { label: 'Unknown', count: 1 });
      continue;
    }
    for (const author of authors) {
      const key = normalizeAuthorKey(author);
      const existing = groups.get(key);
      if (existing) existing.count += 1;
      else groups.set(key, { label: author, count: 1 });
    }
  }

  return sortBuckets(
    [...groups.entries()].map(([key, group]) => ({ key, label: group.label, count: group.count })),
  );
}

export function filterBucketSummaries(buckets: readonly BucketSummary[], query: string): BucketSummary[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...buckets];
  return buckets.filter((bucket) => bucket.label.toLowerCase().includes(trimmed));
}

export function movieInGenre(movie: GenreTitle, key: string): boolean {
  const genres = movie.genres.map((genre) => genre.trim()).filter(Boolean);
  if (key === UNKNOWN_BUCKET) return genres.length === 0;
  return genres.includes(key);
}

export function bookHasAuthor(book: AuthorTitle, key: string): boolean {
  const authors = book.authors.map((author) => author.trim()).filter(Boolean);
  if (key === UNKNOWN_BUCKET) return authors.length === 0;
  return authors.some((author) => normalizeAuthorKey(author) === key);
}
