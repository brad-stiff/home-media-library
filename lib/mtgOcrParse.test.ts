import { describe, expect, it } from 'vitest';

import { parseMtgOcrLines } from './mtgOcrParse';

describe('parseMtgOcrLines', () => {
  it('prefers set code and collector number from the bottom lines', () => {
    const parsed = parseMtgOcrLines([
      'Solitude',
      'Creature — Elemental Incarnation',
      'When you cast this spell, exile up to one target creature.',
      'MH3 123/264',
    ]);
    expect(parsed.setCode).toBe('mh3');
    expect(parsed.collectorNumber).toBe('123');
    expect(parsed.name).toBe('Solitude');
    expect(parsed.fingerprint).toBe('set:mh3|cn:123');
  });

  it('reads set and cn when separated by a middle dot', () => {
    const parsed = parseMtgOcrLines(['Lightning Bolt', 'BLB · 145']);
    expect(parsed.setCode).toBe('blb');
    expect(parsed.collectorNumber).toBe('145');
    expect(parsed.fingerprint).toBe('set:blb|cn:145');
  });

  it('pairs a slash collector line with a neighboring set code', () => {
    const parsed = parseMtgOcrLines(['Counterspell', '123/280', 'MH2']);
    expect(parsed.setCode).toBe('mh2');
    expect(parsed.collectorNumber).toBe('123');
  });

  it('falls back to name when there is no collector line', () => {
    const parsed = parseMtgOcrLines([
      'Black Lotus',
      'Artifact',
      '{T}, Sacrifice Black Lotus: Add three mana of any one color.',
    ]);
    expect(parsed.setCode).toBeNull();
    expect(parsed.collectorNumber).toBeNull();
    expect(parsed.name).toBe('Black Lotus');
    expect(parsed.fingerprint).toBe('name:black lotus');
  });

  it('returns an empty fingerprint when lines are noise', () => {
    const parsed = parseMtgOcrLines(['Creature', 'Instant', '12/280']);
    expect(parsed.fingerprint).toBe('');
  });
});
