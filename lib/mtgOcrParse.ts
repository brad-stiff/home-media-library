export type MtgOcrParse = {
  /** Normalized fingerprint for same-card debounce and queue dedupe. */
  fingerprint: string;
  setCode: string | null;
  collectorNumber: string | null;
  name: string | null;
};

const NOISE =
  /^(legendary|creature|instant|sorcery|enchantment|artifact|land|planeswalker|battle|basic|token|emblem|card|magic|the gathering|illustrated by|©|™)$/i;

const TYPE_LINE =
  /\b(legendary\s+)?(creature|instant|sorcery|enchantment|artifact|land|planeswalker|battle|tribal)\b/i;

/** Words that look like set codes but are not. */
const NOT_SET = new Set([
  'the',
  'and',
  'for',
  'you',
  'are',
  'not',
  'this',
  'that',
  'with',
  'from',
  'when',
  'into',
  'mana',
  'tap',
  'untap',
  'draw',
  'cast',
  'play',
  'put',
  'add',
  'pay',
  'gain',
  'lose',
  'deal',
  'each',
  'target',
  'creature',
  'player',
  'opponent',
  'library',
  'graveyard',
  'exile',
  'battlefield',
  'hand',
  'stack',
  'rare',
  'mythic',
  'common',
  'uncommon',
  'foil',
]);

function cleanLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

function normalizeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

function normalizeFingerprint(parts: { setCode: string | null; collectorNumber: string | null; name: string | null }): string {
  if (parts.setCode && parts.collectorNumber) {
    return `set:${parts.setCode.toLowerCase()}|cn:${parts.collectorNumber.toLowerCase()}`;
  }
  if (parts.name) {
    return `name:${parts.name.toLowerCase()}`;
  }
  return '';
}

/** Collector number from "123/280", "123a", or "123". */
function parseCollectorToken(raw: string): string | null {
  const slash = raw.match(/^(\d{1,4}[a-zA-Z]?)\s*\/\s*\d{1,4}/);
  if (slash) return slash[1].toLowerCase();
  const plain = raw.match(/^(\d{1,4}[a-zA-Z]?)$/);
  if (plain) return plain[1].toLowerCase();
  return null;
}

function looksLikeSetCode(token: string): boolean {
  const t = token.toLowerCase();
  if (!/^[a-z0-9]{2,5}$/.test(t)) return false;
  if (NOT_SET.has(t)) return false;
  // Pure digits are collector numbers, not set codes.
  if (/^\d+$/.test(t)) return false;
  return true;
}

/**
 * Prefer a set code + collector number from OCR lines; otherwise the best card-name guess.
 * Lines are typically top-to-bottom from Vision / ML Kit.
 */
export function parseMtgOcrLines(lines: string[]): MtgOcrParse {
  const cleaned = lines.map(cleanLine).filter(Boolean);

  let setCode: string | null = null;
  let collectorNumber: string | null = null;

  // Scan from the bottom — collector info is usually in the lower third.
  for (let i = cleaned.length - 1; i >= 0; i -= 1) {
    const line = cleaned[i];

    // "MH3 123" / "mh3 · 123" / "BLB 45/281"
    const setThenCn = line.match(
      /\b([A-Za-z0-9]{2,5})\s*[·•.\- ]+\s*(\d{1,4}[a-zA-Z]?(?:\s*\/\s*\d{1,4})?)\b/,
    );
    if (setThenCn && looksLikeSetCode(setThenCn[1])) {
      const cn = parseCollectorToken(setThenCn[2].replace(/\s+/g, ''));
      if (cn) {
        setCode = setThenCn[1].toLowerCase();
        collectorNumber = cn;
        break;
      }
    }

    // "123/280 M" or "123/280" alone — look at neighboring lines for a set code.
    const cnOnly = line.match(/\b(\d{1,4}[a-zA-Z]?)\s*\/\s*\d{1,4}\b/);
    if (cnOnly) {
      collectorNumber = cnOnly[1].toLowerCase();
      for (const neighbor of [cleaned[i + 1], cleaned[i - 1], cleaned[i + 2], cleaned[i - 2]]) {
        if (!neighbor) continue;
        const token = neighbor.split(/\s+/)[0];
        if (token && looksLikeSetCode(token)) {
          setCode = token.toLowerCase();
          break;
        }
        if (looksLikeSetCode(neighbor)) {
          setCode = neighbor.toLowerCase();
          break;
        }
      }
      if (setCode) break;
      // Keep cn even without set; name path may still help.
    }
  }

  // Name: first substantial top line that is not a type line or noise.
  let name: string | null = null;
  for (const line of cleaned.slice(0, 8)) {
    if (line.length < 2 || line.length > 80) continue;
    if (NOISE.test(line)) continue;
    if (TYPE_LINE.test(line)) continue;
    if (/^[\d{}/★☆✦·•.\- ]+$/.test(line)) continue;
    if (looksLikeSetCode(line) && line.length <= 5) continue;
    if (/^\d{1,4}[a-zA-Z]?\s*\/\s*\d{1,4}/.test(line)) continue;
    // Skip mana-cost-ish lines.
    if (/^[{}WUBRGCX\d\s/]+$/i.test(line) && line.length < 20) continue;
    name = normalizeName(line);
    break;
  }

  // If we only got a cn without set, drop cn so we do not invent a set+cn lookup.
  if (collectorNumber && !setCode) {
    collectorNumber = null;
  }

  const fingerprint = normalizeFingerprint({ setCode, collectorNumber, name });
  return { fingerprint, setCode, collectorNumber, name };
}
