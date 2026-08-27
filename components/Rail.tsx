"use client";

import type { DraftResponse, FieldKey, FieldResult } from "@/lib/schema";
import RailCard from "./RailCard";
import type { Decision, Decisions, NoteModel } from "./note-model";

type Props = {
  model: NoteModel;
  fields: readonly FieldResult[];
  provenance: Pick<
    DraftResponse,
    "model" | "prompt_version" | "latency_ms" | "decoding"
  > | null;
  decisions: Decisions;
  activeField: FieldKey | null;
  offsets: Partial<Record<FieldKey, number>>;
  loading: boolean;
  error: string | null;
  onActivate: (key: FieldKey | null) => void;
  onDecide: (key: FieldKey, decision: Decision | undefined) => void;
  registerCard: (key: FieldKey, el: HTMLElement | null) => void;
  railRef: React.Ref<HTMLDivElement>;
};

/** Vertical rhythm between cards before any span alignment is applied. */
export const CARD_GAP = 10;

export default function Rail({
  model,
  fields,
  provenance,
  decisions,
  activeField,
  offsets,
  loading,
  error,
  onActivate,
  onDecide,
  registerCard,
  railRef,
}: Props) {
  const byKey = new Map(fields.map((f) => [f.field_key, f]));

  // Announced to assistive technology when a draft lands. Sighted users get the
  // same information from the cards and the counter; without this a screen
  // reader user is told nothing at all when the rail re-renders.
  const proposed = fields.filter((f) => f.state === "proposed").length;
  const conflicting = fields.filter((f) => f.state === "conflicting").length;
  const empty = fields.filter(
    (f) => f.state === "insufficient_evidence",
  ).length;
  const summary =
    provenance === null
      ? ""
      : `Draft ready. ${proposed} field${proposed === 1 ? "" : "s"} proposed, ` +
        `${conflicting} conflicting, ${empty} with no evidence in this note.`;

  return (
    <aside aria-label="Drafted fields" aria-busy={loading} className="min-w-0">
      <p role="status" aria-live="polite" className="sr-only">
        {loading ? "Reading the note and locating evidence." : summary}
      </p>

      <header className="border-b border-[var(--rule)] pb-2">
        <h2 className="font-sans text-[13px] tracking-[0.02em] text-[var(--ink)]">
          Draft · {fields.length} fields
        </h2>
        <p className="mt-1 font-mono text-[11px] text-[var(--muted)] break-words">
          {provenance
            ? `${provenance.model} · ${provenance.prompt_version} · ${provenance.latency_ms}ms · ${provenance.decoding}`
            : "no draft yet"}
        </p>
      </header>

      {error !== null && (
        <p
          role="alert"
          className="mt-3 border-l-2 pl-2.5 font-sans text-[13px] leading-snug"
          style={{ borderColor: "var(--conflict)", color: "var(--conflict)" }}
        >
          {error}
        </p>
      )}

      {loading && (
        <p className="mt-3 font-sans text-[13px] text-[var(--muted)]">
          Reading the note and locating evidence…
        </p>
      )}

      {!loading && error === null && fields.length === 0 && (
        <p className="mt-3 font-sans text-[13px] text-[var(--muted)]">
          Select a note or paste one, then generate a draft.
        </p>
      )}

      <div ref={railRef} className="flex flex-col pt-3">
        {model.cardOrder.map((key, i) => {
          const field = byKey.get(key);
          if (field === undefined) return null;
          return (
            <RailCard
              key={key}
              field={field}
              decision={decisions[key]}
              active={activeField === key}
              delayMs={model.cardDelayMs.get(key) ?? 0}
              marginTop={offsets[key] ?? (i === 0 ? 0 : CARD_GAP)}
              onActivate={onActivate}
              onDecide={onDecide}
              registerCard={registerCard}
            />
          );
        })}
      </div>
    </aside>
  );
}
