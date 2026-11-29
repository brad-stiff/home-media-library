import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearMtgScanSession,
  enqueueCertain,
  enqueueNeedsReview,
  getMtgScanSession,
  resolveNeedsReview,
  setCertainFoil,
} from './mtgScanSession';
import type { ScryfallCard } from './scryfall';

function card(id: string, name = 'Solitude'): ScryfallCard {
  return { id, name, set: 'mh3', collector_number: '1' };
}

describe('mtgScanSession', () => {
  beforeEach(() => {
    clearMtgScanSession();
  });

  it('bumps qty when the same Scryfall id is scanned again', () => {
    enqueueCertain(card('a'), 'set:mh3|cn:1');
    enqueueCertain(card('a'), 'set:mh3|cn:1');
    const { certain } = getMtgScanSession();
    expect(certain).toHaveLength(1);
    expect(certain[0].qty).toBe(2);
  });

  it('keeps separate rows for different printings', () => {
    enqueueCertain(card('a'), 'set:mh3|cn:1');
    enqueueCertain(card('b', 'Solitude'), 'set:mh2|cn:1');
    expect(getMtgScanSession().certain).toHaveLength(2);
  });

  it('bumps needs-review qty by fingerprint', () => {
    enqueueNeedsReview({
      fingerprint: 'name:bolt',
      ocrName: 'Lightning Bolt',
      ocrSet: null,
      ocrCollector: null,
      candidates: [card('x', 'Lightning Bolt'), card('y', 'Lightning Bolt')],
    });
    enqueueNeedsReview({
      fingerprint: 'name:bolt',
      ocrName: 'Lightning Bolt',
      ocrSet: null,
      ocrCollector: null,
      candidates: [card('x', 'Lightning Bolt')],
    });
    expect(getMtgScanSession().needsReview[0].qty).toBe(2);
  });

  it('moves a review pick into certain with qty preserved', () => {
    enqueueNeedsReview({
      fingerprint: 'name:bolt',
      ocrName: 'Lightning Bolt',
      ocrSet: null,
      ocrCollector: null,
      candidates: [card('x', 'Lightning Bolt')],
    });
    const reviewId = getMtgScanSession().needsReview[0].id;
    // Simulate a second scan before resolve.
    enqueueNeedsReview({
      fingerprint: 'name:bolt',
      ocrName: 'Lightning Bolt',
      ocrSet: null,
      ocrCollector: null,
      candidates: [card('x', 'Lightning Bolt')],
    });
    resolveNeedsReview(reviewId, card('x', 'Lightning Bolt'));
    const session = getMtgScanSession();
    expect(session.needsReview).toHaveLength(0);
    expect(session.certain).toHaveLength(1);
    expect(session.certain[0].qty).toBe(2);
    expect(session.certain[0].foil).toBe(false);
  });

  it('sets foil only on the certain row', () => {
    enqueueCertain(card('a'), 'fp');
    const id = getMtgScanSession().certain[0].id;
    setCertainFoil(id, true);
    expect(getMtgScanSession().certain[0].foil).toBe(true);
  });
});
