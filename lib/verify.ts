import {
  FIELDS,
  FIELD_KEYS,
  type Candidate,
  type FieldKey,
  type FieldResult,
  type LedgerEntry,
  type Rejection,
  type RejectReason,
  type VerifiedSpan,
  type VerifyResult,
} from "./schema";

/**
 * Server-side verification of model candidates.
 *
 * The model is never trusted to state a value. It returns {field_key, quote, value};
 * this module locates the quote in the note itself, and only text that is literally
 * present in the note can support a value.
 *
 * Pure: no database, no network, no fs. Two normalisations only (NFC + whitespace
 * collapse). No fuzzy matching, no stemming, no case folding, no punctuation
 * stripping, no similarity threshold - every span is anchored to literal text.
 */

/* -------------------------------------------------------------------------- */
/* Normalisation primitives                                                   */
/* -------------------------------------------------------------------------- */

/** Whitespace that collapses to a single space. NBSP is included deliberately. */
const WS = /[ \t\n\r\f\v\u00A0]/;

/**
 * Combining marks. Used only to keep a base character and its marks inside one
 * segment, so NFC can compose them. Explicit ranges rather than \p{M} because the
 * project targets ES2017, where Unicode property escapes are not available.
 */
const COMBINING_MARK =
  /[\u0300-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0711\u0730-\u074A\u07A6-\u07B0\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u093A-\u094F\u0951-\u0957\u0962\u0963\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20F0\uFE20-\uFE2F]/;

/** Code units consumed by the code point starting at `i` (1, or 2 for a surrogate pair). */
function codeUnitsAt(s: string, i: number): number {
  const c = s.charCodeAt(i);
  if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
    const d = s.charCodeAt(i + 1);
    if (d >= 0xdc00 && d <= 0xdfff) return 2;
  }
  return 1;
}

/**
 * The two permitted transforms, applied to a quote:
 * NFC, then whitespace runs (incl. NBSP) to a single space, then trim.
 */
export function normalizeQuote(quote: string): string {
  return quote
    .normalize("NFC")
    .replace(/[ \t\n\r\f\v\u00A0]+/g, " ")
    .trim();
}

/* -------------------------------------------------------------------------- */
/* The offset map                                                             */
/* -------------------------------------------------------------------------- */

/**
 * A normalised copy of the note, plus - per normalised character - the half-open
 * range of ORIGINAL indices it came from. Offsets handed back to callers are
 * always offsets into the original note body.
 */
export type NoteIndex = {
  /** The normalised note. Matching happens here; offsets are never reported from here. */
  text: string;
  /** starts[i] = original index at which normalised char i begins. */
  starts: number[];
  /** ends[i] = original index just past the last original char behind normalised char i. */
  ends: number[];
};

/**
 * Build the normalised note and the map back into the original string in one walk.
 *
 * Two kinds of step:
 *  - a whitespace run of any length emits ONE space, mapped back to the first
 *    character of the run and ending one character in, so a span can never absorb
 *    trailing whitespace;
 *  - otherwise a base code point plus any following combining marks form one
 *    segment, NFC-normalised as a unit (this is what composes a decomposed
 *    "a" + U+0308 into "a-umlaut"). NFC can change length, so every normalised
 *    character the segment produced maps back to the whole original segment.
 */
export function buildNoteIndex(noteBody: string): NoteIndex {
  const starts: number[] = [];
  const ends: number[] = [];
  let text = "";

  const n = noteBody.length;
  let i = 0;

  while (i < n) {
    if (WS.test(noteBody.charAt(i))) {
      let j = i;
      while (j < n && WS.test(noteBody.charAt(j))) j++;
      text += " ";
      starts.push(i);
      ends.push(i + 1);
      i = j;
      continue;
    }

    let j = i + codeUnitsAt(noteBody, i);
    while (j < n) {
      const w = codeUnitsAt(noteBody, j);
      if (!COMBINING_MARK.test(noteBody.slice(j, j + w))) break;
      j += w;
    }

    const segment = noteBody.slice(i, j).normalize("NFC");
    for (let k = 0; k < segment.length; k++) {
      starts.push(i);
      ends.push(j);
    }
    text += segment;
    i = j;
  }

  return { text, starts, ends };
}

/* -------------------------------------------------------------------------- */
/* Locating a quote                                                           */
/* -------------------------------------------------------------------------- */

export type QuoteMatch =
  | { ok: true; start: number; end: number }
  | {
      ok: false;
      reason: Extract<RejectReason, "quote_not_found" | "quote_ambiguous">;
    };

/**
 * Locate a quote in the note. First occurrence via indexOf; a second occurrence
 * makes it ambiguous. A RegExp is never built from model output.
 */
export function locateQuote(
  noteBody: string,
  index: NoteIndex,
  quote: string,
): QuoteMatch {
  const q = normalizeQuote(quote);
  if (q.length === 0) return { ok: false, reason: "quote_not_found" };

  const first = index.text.indexOf(q);
  if (first === -1) return { ok: false, reason: "quote_not_found" };
  if (index.text.indexOf(q, first + 1) !== -1) {
    return { ok: false, reason: "quote_ambiguous" };
  }

  const start = index.starts[first];
  const end = index.ends[first + q.length - 1];

  // Redundant assertion, kept on purpose: the original slice we are about to hand
  // to the UI must still be the quote we matched, under the same two transforms.
  // If the map and the match ever disagree, refuse the span rather than underline
  // the wrong text.
  if (normalizeQuote(noteBody.slice(start, end)) !== q) {
    return { ok: false, reason: "quote_not_found" };
  }

  return { ok: true, start, end };
}

/* -------------------------------------------------------------------------- */
/* Field and value checks                                                     */
/* -------------------------------------------------------------------------- */

export function isFieldKey(key: string): key is FieldKey {
  return (FIELD_KEYS as readonly string[]).indexOf(key) !== -1;
}

/**
 * Exact membership only. Never coerce, never fuzzy-match, never take the nearest
 * option: "a few" is a rejection, not a 3.
 */
export function isAllowedValue(key: FieldKey, value: string): boolean {
  const def = FIELDS[key];
  if (def.type === "enum") return def.values.indexOf(value) !== -1;
  if (!/^\d+$/.test(value)) return false;
  const n = Number(value);
  return n >= def.min && n <= def.max;
}

/* -------------------------------------------------------------------------- */
/* verify                                                                     */
/* -------------------------------------------------------------------------- */

export function verify(noteBody: string, candidates: Candidate[]): VerifyResult {
  const index = buildNoteIndex(noteBody);
  const rejected: Rejection[] = [];
  const ledger: LedgerEntry[] = [];
  const survivors = new Map<FieldKey, VerifiedSpan[]>();

  const reject = (
    field_key: string,
    quote: string,
    value: string,
    reason: RejectReason,
  ) => {
    rejected.push({ field_key, quote, value, reason });
    ledger.push({ field_key, quote, value, verdict: "rejected", reason, span: null });
  };

  for (const candidate of candidates) {
    const { field_key, quote, value } = candidate;

    // 1. field_key must be a known field
    if (!isFieldKey(field_key)) {
      reject(field_key, quote, value, "unknown_field");
      continue;
    }

    // 2. value must be a member of that field's enum / integer range
    if (!isAllowedValue(field_key, value)) {
      reject(field_key, quote, value, "value_not_in_enum");
      continue;
    }

    // 3, 4, 5. locate, ambiguity check, redundant slice assertion
    const match = locateQuote(noteBody, index, quote);
    if (!match.ok) {
      reject(field_key, quote, value, match.reason);
      continue;
    }

    const span: VerifiedSpan = {
      start: match.start,
      end: match.end,
      text: noteBody.slice(match.start, match.end),
      value,
    };
    ledger.push({
      field_key,
      quote,
      value,
      verdict: "accepted",
      reason: null,
      span,
    });

    const bucket = survivors.get(field_key);
    if (bucket) bucket.push(span);
    else survivors.set(field_key, [span]);
  }

  const fields: FieldResult[] = FIELD_KEYS.map((field_key) => {
    const spans = (survivors.get(field_key) ?? [])
      .slice()
      .sort((a, b) => a.start - b.start);

    if (spans.length === 0) {
      return {
        field_key,
        state: "insufficient_evidence",
        value: null,
        spans: [],
      };
    }

    const firstSpan = spans[0];
    let sameValue = true;
    for (const span of spans) {
      if (span.value !== firstSpan.value) {
        sameValue = false;
        break;
      }
    }

    if (sameValue) {
      // One survivor, or several that agree: keep the first span by start offset.
      return {
        field_key,
        state: "proposed",
        value: firstSpan.value,
        spans: [firstSpan],
      };
    }

    // Disagreement is surfaced, never resolved by the machine.
    return { field_key, state: "conflicting", value: null, spans };
  });

  return { fields, rejected, ledger };
}
