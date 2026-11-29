import type { ScryfallCard } from './scryfall';

export type ScanCertainItem = {
  id: string;
  card: ScryfallCard;
  qty: number;
  foil: boolean;
  /** Debounce / dedupe key from OCR. */
  fingerprint: string;
};

export type ScanNeedsReviewItem = {
  id: string;
  fingerprint: string;
  ocrName: string | null;
  ocrSet: string | null;
  ocrCollector: string | null;
  candidates: ScryfallCard[];
  qty: number;
};

export type MtgScanSession = {
  certain: ScanCertainItem[];
  needsReview: ScanNeedsReviewItem[];
};

type Listener = () => void;

let session: MtgScanSession = { certain: [], needsReview: [] };
const listeners = new Set<Listener>();
let idSeq = 0;

function nextId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${idSeq}`;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function replace(next: MtgScanSession) {
  session = next;
  emit();
}

export function getMtgScanSession(): MtgScanSession {
  return session;
}

export function subscribeMtgScanSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearMtgScanSession() {
  replace({ certain: [], needsReview: [] });
}

/** Queue a certain printing; bump qty when the same Scryfall id is already queued. */
export function enqueueCertain(card: ScryfallCard, fingerprint: string): ScanCertainItem {
  const existing = session.certain.find((row) => row.card.id === card.id);
  if (existing) {
    const nextCertain = session.certain.map((row) =>
      row.id === existing.id ? { ...row, qty: row.qty + 1, fingerprint } : row,
    );
    replace({ ...session, certain: nextCertain });
    return nextCertain.find((row) => row.id === existing.id)!;
  }

  const item: ScanCertainItem = {
    id: nextId('c'),
    card,
    qty: 1,
    foil: false,
    fingerprint,
  };
  replace({ ...session, certain: [item, ...session.certain] });
  return item;
}

/** Queue an uncertain hit; bump qty when the same fingerprint is already waiting. */
export function enqueueNeedsReview(input: {
  fingerprint: string;
  ocrName: string | null;
  ocrSet: string | null;
  ocrCollector: string | null;
  candidates: ScryfallCard[];
}): ScanNeedsReviewItem {
  const existing = session.needsReview.find((row) => row.fingerprint === input.fingerprint);
  if (existing) {
    const nextReview = session.needsReview.map((row) =>
      row.id === existing.id
        ? {
            ...row,
            qty: row.qty + 1,
            candidates: input.candidates.length > 0 ? input.candidates : row.candidates,
          }
        : row,
    );
    replace({ ...session, needsReview: nextReview });
    return nextReview.find((row) => row.id === existing.id)!;
  }

  const item: ScanNeedsReviewItem = {
    id: nextId('r'),
    fingerprint: input.fingerprint,
    ocrName: input.ocrName,
    ocrSet: input.ocrSet,
    ocrCollector: input.ocrCollector,
    candidates: input.candidates,
    qty: 1,
  };
  replace({ ...session, needsReview: [...session.needsReview, item] });
  return item;
}

export function setCertainFoil(id: string, foil: boolean) {
  replace({
    ...session,
    certain: session.certain.map((row) => (row.id === id ? { ...row, foil } : row)),
  });
}

export function removeCertain(id: string) {
  replace({ ...session, certain: session.certain.filter((row) => row.id !== id) });
}

export function removeNeedsReview(id: string) {
  replace({
    ...session,
    needsReview: session.needsReview.filter((row) => row.id !== id),
  });
}

/** Move a needs-review row into the certain queue with the chosen printing. */
export function resolveNeedsReview(id: string, card: ScryfallCard) {
  const row = session.needsReview.find((item) => item.id === id);
  if (!row) return;

  const without = session.needsReview.filter((item) => item.id !== id);
  const existing = session.certain.find((item) => item.card.id === card.id);
  let certain: ScanCertainItem[];
  if (existing) {
    certain = session.certain.map((item) =>
      item.id === existing.id
        ? { ...item, qty: item.qty + row.qty, fingerprint: row.fingerprint }
        : item,
    );
  } else {
    certain = [
      {
        id: nextId('c'),
        card,
        qty: row.qty,
        foil: false,
        fingerprint: row.fingerprint,
      },
      ...session.certain,
    ];
  }
  replace({ certain, needsReview: without });
}

export function sessionQueueCount(s: MtgScanSession = session): number {
  return s.certain.reduce((n, row) => n + row.qty, 0) + s.needsReview.reduce((n, row) => n + row.qty, 0);
}
