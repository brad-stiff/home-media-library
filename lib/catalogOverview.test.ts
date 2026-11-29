import { describe, expect, it } from 'vitest';

import {
  UNKNOWN_BUCKET,
  bookHasAuthor,
  filterBucketSummaries,
  movieInGenre,
  normalizeAuthorKey,
  summarizeBookAuthors,
  summarizeMovieGenres,
} from './catalogOverview';

describe('normalizeAuthorKey', () => {
  it('trims and case-folds', () => {
    expect(normalizeAuthorKey('  Frank Herbert  ')).toBe('frank herbert');
    expect(normalizeAuthorKey('FRANK HERBERT')).toBe('frank herbert');
  });
});

describe('summarizeMovieGenres', () => {
  it('counts multi-genre movies in every bucket and sorts alphabetically', () => {
    expect(
      summarizeMovieGenres([
        { genres: ['Action', 'Sci-Fi'] },
        { genres: ['Comedy'] },
        { genres: ['Action'] },
      ]),
    ).toEqual([
      { key: 'Action', label: 'Action', count: 2 },
      { key: 'Comedy', label: 'Comedy', count: 1 },
      { key: 'Sci-Fi', label: 'Sci-Fi', count: 1 },
    ]);
  });

  it('puts empty genres in Unknown', () => {
    expect(
      summarizeMovieGenres([{ genres: [] }, { genres: ['Drama'] }, { genres: ['  '] }]),
    ).toEqual([
      { key: 'Drama', label: 'Drama', count: 1 },
      { key: UNKNOWN_BUCKET, label: 'Unknown', count: 2 },
    ]);
  });
});

describe('summarizeBookAuthors', () => {
  it('groups authors with case-folding and keeps first-seen spelling', () => {
    expect(
      summarizeBookAuthors([
        { authors: ['Frank Herbert'] },
        { authors: ['frank herbert', 'Brian Herbert'] },
        { authors: ['Ursula K. Le Guin'] },
      ]),
    ).toEqual([
      { key: 'brian herbert', label: 'Brian Herbert', count: 1 },
      { key: 'frank herbert', label: 'Frank Herbert', count: 2 },
      { key: 'ursula k. le guin', label: 'Ursula K. Le Guin', count: 1 },
    ]);
  });

  it('puts empty authors in Unknown and counts co-authors in each bucket', () => {
    expect(
      summarizeBookAuthors([{ authors: [] }, { authors: ['A', 'B'] }, { authors: ['  '] }]),
    ).toEqual([
      { key: 'a', label: 'A', count: 1 },
      { key: 'b', label: 'B', count: 1 },
      { key: UNKNOWN_BUCKET, label: 'Unknown', count: 2 },
    ]);
  });
});

describe('filterBucketSummaries', () => {
  const buckets = [
    { key: 'Action', label: 'Action', count: 2 },
    { key: 'Comedy', label: 'Comedy', count: 1 },
  ];

  it('returns all buckets when the query is blank', () => {
    expect(filterBucketSummaries(buckets, '  ')).toEqual(buckets);
  });

  it('matches labels case-insensitively', () => {
    expect(filterBucketSummaries(buckets, 'act')).toEqual([buckets[0]]);
  });
});

describe('membership', () => {
  it('matches movies by genre name and Unknown when empty', () => {
    expect(movieInGenre({ genres: ['Action', 'Comedy'] }, 'Action')).toBe(true);
    expect(movieInGenre({ genres: ['Action'] }, 'Drama')).toBe(false);
    expect(movieInGenre({ genres: [] }, UNKNOWN_BUCKET)).toBe(true);
    expect(movieInGenre({ genres: ['Action'] }, UNKNOWN_BUCKET)).toBe(false);
  });

  it('matches books by normalized author and Unknown when empty', () => {
    expect(bookHasAuthor({ authors: ['Frank Herbert'] }, 'frank herbert')).toBe(true);
    expect(bookHasAuthor({ authors: ['  FRANK HERBERT  '] }, 'frank herbert')).toBe(true);
    expect(bookHasAuthor({ authors: ['Brian Herbert'] }, 'frank herbert')).toBe(false);
    expect(bookHasAuthor({ authors: [] }, UNKNOWN_BUCKET)).toBe(true);
    expect(bookHasAuthor({ authors: ['A'] }, UNKNOWN_BUCKET)).toBe(false);
  });
});
