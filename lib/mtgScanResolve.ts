import { parseMtgOcrLines, type MtgOcrParse } from './mtgOcrParse';
import { getScryfallCardBySetAndNumber, searchScryfallCards, type ScryfallCard } from './scryfall';

export type ScanResolveCertain = {
  kind: 'certain';
  parse: MtgOcrParse;
  card: ScryfallCard;
};

export type ScanResolveUncertain = {
  kind: 'uncertain';
  parse: MtgOcrParse;
  candidates: ScryfallCard[];
};

export type ScanResolveEmpty = {
  kind: 'empty';
  parse: MtgOcrParse;
};

export type ScanResolveResult = ScanResolveCertain | ScanResolveUncertain | ScanResolveEmpty;

function exactNameMatches(name: string, cards: ScryfallCard[]): ScryfallCard[] {
  const needle = name.trim().toLowerCase();
  const exact = cards.filter((card) => card.name.trim().toLowerCase() === needle);
  return exact.length > 0 ? exact : cards;
}

/**
 * OCR lines → Scryfall. Exact set+cn is certain; a single name printing is certain;
 * multiple printings or weak text → uncertain.
 */
export async function resolveMtgScanFromOcr(lines: string[]): Promise<ScanResolveResult> {
  const parse = parseMtgOcrLines(lines);
  if (!parse.fingerprint) {
    return { kind: 'empty', parse };
  }

  if (parse.setCode && parse.collectorNumber) {
    const card = await getScryfallCardBySetAndNumber(parse.setCode, parse.collectorNumber);
    if (card) {
      return { kind: 'certain', parse, card };
    }
    // Fall through to name search when set+cn missed (OCR typo on cn, etc.).
  }

  if (!parse.name) {
    return { kind: 'uncertain', parse, candidates: [] };
  }

  const results = await searchScryfallCards(`!"${parse.name}"`);
  const candidates = exactNameMatches(parse.name, results);

  if (candidates.length === 1) {
    return { kind: 'certain', parse, card: candidates[0] };
  }

  if (candidates.length === 0) {
    // Broader search without exact-name quotes.
    const loose = exactNameMatches(parse.name, await searchScryfallCards(parse.name));
    if (loose.length === 1) {
      return { kind: 'certain', parse, card: loose[0] };
    }
    return { kind: 'uncertain', parse, candidates: loose.slice(0, 20) };
  }

  return { kind: 'uncertain', parse, candidates: candidates.slice(0, 20) };
}
