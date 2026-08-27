import type { FieldKey, FieldResult, FieldState } from "@/lib/schema";

/**
 * A verified span, flattened out of its FieldResult and placed in document
 * order. The field key travels with the span, so highlight linking is a closure
 * lookup rather than a scan: O(1) per mouse event.
 */
export type MarkedSpan = {
  id: string;
  fieldKey: FieldKey;
  state: FieldState;
  value: string;
  start: number;
  end: number;
  /** Position in document order, used for the underline draw sequence. */
  order: number;
};

export type Segment =
  | { kind: "text"; key: string; text: string }
  | { kind: "mark"; key: string; text: string; span: MarkedSpan };

export type NoteParagraph = { key: string; segments: Segment[] };

export type NoteModel = {
  /** Paragraphs of the body, split on blank lines. Single \n stays inside. */
  paragraphs: NoteParagraph[];
  /** Every rendered span, in document order. */
  spans: MarkedSpan[];
  /** Field keys ordered by first evidence; fields without evidence come last. */
  cardOrder: FieldKey[];
  /** First span id per field — the one a card aligns itself to. */
  firstSpanId: Map<FieldKey, string>;
  /**
   * Start offset → the field its rendered span belongs to. Lets a ledger row
   * light its span without scanning: O(1) per mouse event, like the cards.
   */
  fieldBySpanStart: Map<number, FieldKey>;
  /** Fade-in delay per field, precomputed once per draft. */
  cardDelayMs: Map<FieldKey, number>;
};

const STEP_MS = 90;
const DRAW_MS = 240;
/** Caps the stagger so the whole sequence stays under 900ms. */
const MAX_STEPS = 6;

function stepDelay(order: number): number {
  return Math.min(order, MAX_STEPS) * STEP_MS;
}

export function spanDelayMs(span: MarkedSpan): number {
  return stepDelay(span.order);
}

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/** Byte-range paragraphs, offsets preserved. Blank lines separate; \n does not. */
function paragraphRanges(body: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const re = /\n[ \t]*\n[\s]*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    if (m.index > last) out.push({ start: last, end: m.index });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ start: last, end: body.length });
  return out.length > 0 ? out : [{ start: 0, end: body.length }];
}

/**
 * Builds everything the note reader and the rail need, once per draft.
 *
 * Offsets index into `body` exactly as returned by the API, so `body.slice`
 * is the text to underline. Nothing here normalises, trims or re-wraps it.
 */
export function buildNoteModel(
  body: string,
  fields: readonly FieldResult[],
): NoteModel {
  const collected: Omit<MarkedSpan, "order">[] = [];
  for (const field of fields) {
    field.spans.forEach((span, i) => {
      const start = clamp(span.start, 0, body.length);
      const end = clamp(span.end, 0, body.length);
      if (end <= start) return;
      collected.push({
        id: `${field.field_key}-${i}`,
        fieldKey: field.field_key,
        state: field.state,
        value: span.value,
        start,
        end,
      });
    });
  }

  collected.sort((a, b) => a.start - b.start || a.end - b.end);

  // Spans never overlap in practice. If two do, keep the earlier one.
  const spans: MarkedSpan[] = [];
  let cursor = 0;
  for (const candidate of collected) {
    if (candidate.start < cursor) continue;
    spans.push({ ...candidate, order: spans.length });
    cursor = candidate.end;
  }

  const paragraphs: NoteParagraph[] = [];
  let si = 0;
  paragraphRanges(body).forEach((range, pi) => {
    const segments: Segment[] = [];
    let pos = range.start;
    while (si < spans.length) {
      const span = spans[si];
      if (span.start >= range.end) break;
      if (span.start < pos || span.end > range.end) {
        // Starts before the cursor or straddles a paragraph break: skip it
        // rather than crash. Consumed so it cannot block later paragraphs.
        si += 1;
        continue;
      }
      if (span.start > pos) {
        segments.push({
          kind: "text",
          key: `t${pos}`,
          text: body.slice(pos, span.start),
        });
      }
      segments.push({
        kind: "mark",
        key: `m${span.id}`,
        text: body.slice(span.start, span.end),
        span,
      });
      pos = span.end;
      si += 1;
    }
    if (pos < range.end) {
      segments.push({
        kind: "text",
        key: `t${pos}`,
        text: body.slice(pos, range.end),
      });
    }
    paragraphs.push({ key: `p${pi}`, segments });
  });

  const firstSpanId = new Map<FieldKey, string>();
  const firstStart = new Map<FieldKey, number>();
  const firstOrder = new Map<FieldKey, number>();
  const fieldBySpanStart = new Map<number, FieldKey>();
  for (const span of spans) {
    fieldBySpanStart.set(span.start, span.fieldKey);
    if (firstSpanId.has(span.fieldKey)) continue;
    firstSpanId.set(span.fieldKey, span.id);
    firstStart.set(span.fieldKey, span.start);
    firstOrder.set(span.fieldKey, span.order);
  }

  const evidenced = fields
    .filter((f) => firstStart.has(f.field_key))
    .sort(
      (a, b) =>
        (firstStart.get(a.field_key) ?? 0) - (firstStart.get(b.field_key) ?? 0),
    );
  const unevidenced = fields.filter((f) => !firstStart.has(f.field_key));
  const cardOrder = [...evidenced, ...unevidenced].map((f) => f.field_key);

  const cardDelayMs = new Map<FieldKey, number>();
  cardOrder.forEach((key, i) => {
    const order = firstOrder.get(key);
    cardDelayMs.set(key, stepDelay(order ?? i) + DRAW_MS);
  });

  return {
    paragraphs,
    spans,
    cardOrder,
    firstSpanId,
    fieldBySpanStart,
    cardDelayMs,
  };
}

/* -------------------------------------------------------------------------- */
/* Decisions — React state only, no persistence.                              */
/* -------------------------------------------------------------------------- */

export type DecisionAction =
  | "accepted"
  | "edited"
  | "rejected"
  | "filled_manually";

export type Decision = {
  action: DecisionAction;
  /** null when rejected. */
  value: string | null;
};

export type Decisions = Partial<Record<FieldKey, Decision>>;

/** A field the reviewer must act on before anything can be confirmed. */
export function blocksConfirmation(state: FieldState): boolean {
  return state === "proposed" || state === "conflicting";
}

export function outstandingCount(
  fields: readonly FieldResult[],
  decisions: Decisions,
): number {
  return fields.filter(
    (f) => blocksConfirmation(f.state) && decisions[f.field_key] === undefined,
  ).length;
}

/** Fields that will be written if the reviewer confirms right now. */
export function confirmableCount(decisions: Decisions): number {
  return Object.values(decisions).filter(
    (d): d is Decision => d !== undefined && d.value !== null,
  ).length;
}

export const STATE_COLOR: Record<FieldState, string> = {
  proposed: "var(--evidence)",
  insufficient_evidence: "var(--uncertain)",
  conflicting: "var(--conflict)",
};

/** The state word, shown as text on every card: never colour alone. */
export const STATE_WORD: Record<FieldState, string> = {
  proposed: "proposed",
  insufficient_evidence: "insufficient evidence",
  conflicting: "conflicting",
};
