"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ApiErrorKind,
  DraftResponse,
  FieldKey,
  FieldResult,
  LedgerEntry,
  Rejection,
} from "@/lib/schema";
import type { SeedNote } from "@/lib/seeds";
import FooterBar from "./FooterBar";
import NoteReader from "./NoteReader";
import Rail, { CARD_GAP } from "./Rail";
import {
  buildNoteModel,
  confirmableCount,
  outstandingCount,
  type Decision,
  type Decisions,
} from "./note-model";

type Provenance = Pick<
  DraftResponse,
  "model" | "prompt_version" | "latency_ms" | "decoding"
>;

const MIN_CHARS = 20;
const MAX_CHARS = 6000;
const NO_FIELDS: readonly FieldResult[] = [];
const NO_REJECTIONS: readonly Rejection[] = [];
const NO_LEDGER: readonly LedgerEntry[] = [];

/* -------------------------------------------------------------------------- */
/* Response narrowing. The client never trusts the shape it gets back.        */
/* -------------------------------------------------------------------------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/**
 * Structural check before anything is rendered. Enough to guarantee the fields
 * this page reads exist and have the right primitive types.
 */
function asDraft(value: unknown): DraftResponse | null {
  if (!isRecord(value)) return null;
  const result = value.result;
  if (!isRecord(result)) return null;
  if (
    !Array.isArray(result.fields) ||
    !Array.isArray(result.rejected) ||
    !Array.isArray(result.ledger)
  ) {
    return null;
  }
  if (
    typeof value.body !== "string" ||
    typeof value.model !== "string" ||
    typeof value.prompt_version !== "string" ||
    typeof value.latency_ms !== "number"
  ) {
    return null;
  }
  return value as DraftResponse;
}

const KIND_COPY: Record<ApiErrorKind, string | null> = {
  rate_limited: "Too many requests. Wait a minute and try again.",
  upstream: "The model provider did not respond. Try generating again.",
  invalid_json:
    "The model returned output that did not match the schema. Try generating again.",
  // A bad request carries a specific, useful message; pass it through.
  bad_request: null,
};

function isKind(value: unknown): value is ApiErrorKind {
  return (
    value === "rate_limited" ||
    value === "upstream" ||
    value === "invalid_json" ||
    value === "bad_request"
  );
}

/**
 * `kind` decides the copy, not the status: invalid_json also arrives as a 502
 * and must not be reported as a provider timeout.
 */
function errorMessage(status: number, payload: unknown): string {
  const body = isRecord(payload) ? payload : {};
  if (isKind(body.kind)) {
    const copy = KIND_COPY[body.kind];
    if (copy !== null) return copy;
  }
  if (typeof body.error === "string" && body.error.length > 0) {
    return body.error;
  }
  if (status === 429) return "Too many requests. Wait a minute and try again.";
  if (status === 502 || status === 503) {
    return "The model provider did not respond. Try generating again.";
  }
  return `The request failed with status ${status}. Try generating again.`;
}

/* -------------------------------------------------------------------------- */

export default function Workbench({ notes }: { notes: readonly SeedNote[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(
    notes.length > 0 ? notes[0].id : null,
  );
  /** The text on screen. Replaced by the API's `body` once a draft returns. */
  const [noteBody, setNoteBody] = useState(notes.length > 0 ? notes[0].body : "");
  const [noteMeta, setNoteMeta] = useState<string | null>(
    notes.length > 0 ? notes[0].meta : null,
  );
  const [pasted, setPasted] = useState("");
  const [fields, setFields] = useState<readonly FieldResult[]>(NO_FIELDS);
  const [rejected, setRejected] =
    useState<readonly Rejection[]>(NO_REJECTIONS);
  const [ledger, setLedger] = useState<readonly LedgerEntry[]>(NO_LEDGER);
  const [provenance, setProvenance] = useState<Provenance | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [activeField, setActiveField] = useState<FieldKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  /** Bumped per draft so the one motion sequence replays. */
  const [runId, setRunId] = useState(0);

  const noteRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef(new Map<FieldKey, HTMLElement>());
  const requestSeq = useRef(0);

  const model = useMemo(
    () => buildNoteModel(noteBody, fields),
    [noteBody, fields],
  );

  /* ---------------------------------------------------------------------- */
  /* Requests                                                               */
  /* ---------------------------------------------------------------------- */

  const generate = useCallback(
    async (payload: { note_id: string } | { body: string }, shown: string) => {
      const seq = requestSeq.current + 1;
      requestSeq.current = seq;

      setNoteBody(shown);
      setFields(NO_FIELDS);
      setRejected(NO_REJECTIONS);
      setLedger(NO_LEDGER);
      setProvenance(null);
      setDecisions({});
      setActiveField(null);
      setConfirmed(false);
      setError(null);
      setLoading(true);

      try {
        const res = await fetch("/api/drafts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const parsed: unknown = await res.json().catch(() => null);
        if (requestSeq.current !== seq) return;

        if (!res.ok) {
          setError(errorMessage(res.status, parsed));
          return;
        }
        const draft = asDraft(parsed);
        if (draft === null) {
          setError(
            "The model returned output that did not match the schema. Try generating again.",
          );
          return;
        }
        // Offsets index into the body the API returned. Render that, unchanged.
        setNoteBody(draft.body);
        setFields(draft.result.fields);
        setRejected(draft.result.rejected);
        setLedger(draft.result.ledger);
        setProvenance({
          model: draft.model,
          prompt_version: draft.prompt_version,
          latency_ms: draft.latency_ms,
          decoding: draft.decoding,
        });
        setRunId((n) => n + 1);
      } catch {
        if (requestSeq.current !== seq) return;
        setError("The model provider did not respond. Try generating again.");
      } finally {
        if (requestSeq.current === seq) setLoading(false);
      }
    },
    [],
  );

  const selectNote = useCallback(
    (note: SeedNote) => {
      setSelectedId(note.id);
      setNoteMeta(note.meta);
      // The note renders immediately; only the rail waits on the model.
      void generate({ note_id: note.id }, note.body);
    },
    [generate],
  );

  const submitPasted = useCallback(() => {
    const body = pasted;
    if (body.length < MIN_CHARS || body.length > MAX_CHARS) return;
    setSelectedId(null);
    setNoteMeta("Pasted note · synthetic");
    void generate({ body }, body);
  }, [generate, pasted]);

  /**
   * The first note drafts on arrival. Seeded notes are served pre-generated,
   * so this costs no model call and the page is never an empty shell.
   */
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current || notes.length === 0) return;
    bootstrapped.current = true;
    void generate({ note_id: notes[0].id }, notes[0].body);
  }, [generate, notes]);

  /* ---------------------------------------------------------------------- */
  /* Aligning each rail card to the span it came from                       */
  /* ---------------------------------------------------------------------- */

  const [offsets, setOffsets] = useState<Partial<Record<FieldKey, number>>>({});

  const registerCard = useCallback((key: FieldKey, el: HTMLElement | null) => {
    if (el === null) cardEls.current.delete(key);
    else cardEls.current.set(key, el);
  }, []);

  const measure = useCallback(() => {
    const note = noteRef.current;
    const rail = railRef.current;
    if (note === null || rail === null) return;

    // Below the two-column breakpoint the rail sits under the note and
    // alignment is dropped entirely.
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      setOffsets((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }

    const railTop = rail.getBoundingClientRect().top;
    const next: Partial<Record<FieldKey, number>> = {};
    let cursor = 0;

    model.cardOrder.forEach((key, i) => {
      const card = cardEls.current.get(key);
      if (card === undefined) return;
      const height = card.getBoundingClientRect().height;
      const base = i === 0 ? 0 : CARD_GAP;
      const natural = cursor + base;

      let desired = natural;
      const spanId = model.firstSpanId.get(key);
      if (spanId !== undefined) {
        const spanEl = note.querySelector(`[data-span-id="${spanId}"]`);
        if (spanEl !== null) {
          desired = spanEl.getBoundingClientRect().top - railTop;
        }
      }

      // Collisions resolve by pushing later cards down; never overlap.
      const top = Math.max(natural, Math.round(desired));
      next[key] = top - cursor;
      cursor = top + height;
    });

    setOffsets((prev) => (sameOffsets(prev, next) ? prev : next));
  }, [model]);

  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(() => measure());
    // Card heights and the note column drive the layout; the rail container's
    // own height is an output, so observing it would feed back on itself.
    if (noteRef.current !== null) observer.observe(noteRef.current);
    for (const el of cardEls.current.values()) observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, decisions, confirmed]);

  /* ---------------------------------------------------------------------- */

  const onDecide = useCallback(
    (key: FieldKey, decision: Decision | undefined) => {
      setConfirmed(false);
      setDecisions((prev) => {
        const next = { ...prev };
        if (decision === undefined) delete next[key];
        else next[key] = decision;
        return next;
      });
    },
    [],
  );

  const outstanding = outstandingCount(fields, decisions);
  const willWrite = confirmableCount(decisions);
  const canConfirm = fields.length > 0 && outstanding === 0;
  const pastedLength = pasted.length;
  const pastedValid =
    pastedLength >= MIN_CHARS && pastedLength <= MAX_CHARS;

  return (
    <>
      <div className="mx-auto w-full max-w-[1240px] flex-1 px-5 pb-28">
        {/* -------------------------------------------------------------- */}
        <div className="border-b border-[var(--rule)] py-3">
          <nav aria-label="Seed notes" className="flex flex-wrap gap-1.5">
            {notes.map((note) => {
              const on = note.id === selectedId;
              return (
                <button
                  key={note.id}
                  type="button"
                  aria-current={on ? "true" : undefined}
                  onClick={() => selectNote(note)}
                  className={`rounded-[3px] border px-2.5 py-1.5 font-sans text-[12px] leading-none transition-colors duration-[120ms] cursor-pointer ${
                    on
                      ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]"
                      : "border-[var(--rule-strong)] text-[var(--ink)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]"
                  }`}
                >
                  {note.label}
                </button>
              );
            })}
          </nav>

          <div className="mt-3 max-w-[62ch]">
            <p className="font-sans text-[12px] text-[var(--muted)]">
              Synthetic data only. Do not paste real patient information.
            </p>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value.slice(0, MAX_CHARS))}
              rows={3}
              maxLength={MAX_CHARS}
              aria-label="Paste a note"
              placeholder="Or paste a note here…"
              className="mt-1.5 w-full resize-y rounded-[3px] border border-[var(--rule-strong)] bg-[color-mix(in_srgb,var(--paper)_50%,#fff)] px-2.5 py-2 font-serif text-[15px] leading-relaxed text-[var(--ink)]"
            />
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-[var(--muted)]">
                {pastedLength} / {MAX_CHARS}
                {pastedLength > 0 && pastedLength < MIN_CHARS
                  ? ` · ${MIN_CHARS - pastedLength} more characters needed`
                  : ""}
              </span>
              <button
                type="button"
                disabled={!pastedValid || loading}
                onClick={submitPasted}
                className="rounded-[3px] border border-[var(--ink)] px-2.5 py-1.5 font-sans text-[12px] leading-none text-[var(--ink)] transition-colors duration-[120ms] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] disabled:cursor-not-allowed disabled:border-[var(--rule)] disabled:text-[var(--muted)] disabled:hover:bg-transparent cursor-pointer"
              >
                Generate draft
              </button>
            </div>
          </div>
        </div>

        {/* -------------------------------------------------------------- */}
        <div
          key={runId}
          className="anim grid grid-cols-1 gap-8 pt-6 lg:grid-cols-[minmax(0,64ch)_minmax(300px,1fr)] lg:gap-10"
        >
          <div className="min-w-0">
            {noteMeta !== null && (
              <p className="mb-4 font-mono text-[11px] text-[var(--muted)]">
                {noteMeta}
              </p>
            )}
            <div ref={noteRef}>
              {noteBody.length > 0 ? (
                <NoteReader
                  model={model}
                  activeField={activeField}
                  onActivate={setActiveField}
                />
              ) : (
                <p className="note-prose text-[var(--muted)]">
                  No note loaded.
                </p>
              )}
            </div>
          </div>

          <Rail
            model={model}
            fields={fields}
            provenance={provenance}
            decisions={decisions}
            activeField={activeField}
            offsets={offsets}
            loading={loading}
            error={error}
            onActivate={setActiveField}
            onDecide={onDecide}
            registerCard={registerCard}
            railRef={railRef}
          />
        </div>

        {confirmed && (
          <Summary fields={fields} decisions={decisions} />
        )}
      </div>

      <FooterBar
        ledger={ledger}
        droppedCount={rejected.length}
        expanded={panelOpen}
        onToggle={() => setPanelOpen((v) => !v)}
        confirmLabel={`Confirm ${willWrite} field${willWrite === 1 ? "" : "s"}`}
        confirmDisabled={!canConfirm}
        outstanding={outstanding}
        onConfirm={() => setConfirmed(true)}
        fieldBySpanStart={model.fieldBySpanStart}
        onActivate={setActiveField}
        activeField={activeField}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

function Summary({
  fields,
  decisions,
}: {
  fields: readonly FieldResult[];
  decisions: Decisions;
}) {
  const rows = fields
    .map((f) => ({ field: f, decision: decisions[f.field_key] }))
    .filter(
      (r): r is { field: FieldResult; decision: Decision } =>
        r.decision !== undefined,
    );

  return (
    <section
      aria-label="Decisions"
      className="mt-10 border-t border-[var(--rule)] pt-4"
    >
      <h2 className="font-sans text-[13px] text-[var(--ink)]">
        Decisions on this note
      </h2>
      <p className="mt-1 font-sans text-[12px] text-[var(--muted)]">
        Held in this page only. Nothing is written anywhere.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse font-mono text-[12px]">
          <thead>
            <tr className="border-b border-[var(--rule)] text-left text-[var(--muted)]">
              <th className="py-1.5 pr-4 font-normal">field_key</th>
              <th className="py-1.5 pr-4 font-normal">value</th>
              <th className="py-1.5 font-normal">action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ field, decision }) => (
              <tr
                key={field.field_key}
                className="border-b border-[var(--rule)]"
              >
                <td className="py-2 pr-4 text-[var(--ink)]">
                  {field.field_key}
                </td>
                <td className="py-2 pr-4 text-[var(--ink)]">
                  {decision.value ?? "—"}
                </td>
                <td className="py-2 text-[var(--muted)]">{decision.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function sameOffsets(
  a: Partial<Record<FieldKey, number>>,
  b: Partial<Record<FieldKey, number>>,
): boolean {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const key = k as FieldKey;
    if (a[key] !== b[key]) return false;
  }
  return true;
}
