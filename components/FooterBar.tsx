"use client";

import type { FieldKey, LedgerEntry } from "@/lib/schema";

type Props = {
  ledger: readonly LedgerEntry[];
  droppedCount: number;
  expanded: boolean;
  onToggle: () => void;
  confirmLabel: string;
  confirmDisabled: boolean;
  outstanding: number;
  onConfirm: () => void;
  /** Start offset → the field whose span is rendered there, or undefined. */
  fieldBySpanStart: Map<number, FieldKey>;
  onActivate: (key: FieldKey | null) => void;
  activeField: FieldKey | null;
};

/**
 * Fixed to the bottom of the viewport and visible at all times, including when
 * nothing was dropped. Expanding it opens an inline panel — never a modal —
 * listing every candidate the model produced and the verdict verification
 * reached on it. A clean run is a result, so the zero is never hidden.
 */
export default function FooterBar({
  ledger,
  droppedCount,
  expanded,
  onToggle,
  confirmLabel,
  confirmDisabled,
  outstanding,
  onConfirm,
  fieldBySpanStart,
  onActivate,
  activeField,
}: Props) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--rule)] bg-[var(--paper)]">
      {expanded && (
        <div
          id="verification-ledger"
          className="max-h-[52vh] overflow-y-auto border-b border-[var(--rule)]"
        >
          <div className="mx-auto max-w-[1240px] px-5 py-4">
            <p className="max-w-[80ch] font-sans text-[13px] leading-snug text-[var(--muted)]">
              Every candidate the model produced is checked three ways before it
              reaches the draft: the field exists in the schema, the value is one
              that field allows, and the quotation appears in the note exactly
              once. Anything that fails a check is dropped and listed here.
            </p>

            {ledger.length === 0 ? (
              <p className="mt-3 font-mono text-[13px] text-[var(--muted)]">
                no candidates on this note
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse font-mono text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--rule)] text-left text-[var(--muted)]">
                      <th className="py-1.5 pr-4 font-normal">verdict</th>
                      <th className="py-1.5 pr-4 font-normal">field_key</th>
                      <th className="py-1.5 pr-4 font-normal">value</th>
                      <th className="py-1.5 pr-4 font-normal">quote</th>
                      <th className="py-1.5 font-normal">reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((entry, i) => (
                      <LedgerRow
                        key={`${entry.field_key}-${i}`}
                        entry={entry}
                        fieldBySpanStart={fieldBySpanStart}
                        onActivate={onActivate}
                        activeField={activeField}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[13px] text-[var(--ink)]">
            {ledger.length} candidate{ledger.length === 1 ? "" : "s"} verified
            {" · "}
            <span
              style={{
                color:
                  droppedCount > 0 ? "var(--conflict)" : "var(--muted)",
              }}
            >
              {droppedCount} dropped
            </span>
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="verification-ledger"
            onClick={onToggle}
            className="font-sans text-[12px] leading-none rounded-[3px] border border-[var(--rule)] px-2.5 py-1.5 text-[var(--ink)] transition-colors duration-[120ms] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] cursor-pointer"
          >
            {expanded ? "hide" : "show"}
          </button>
        </div>

        <div className="flex items-center gap-3">
          {outstanding > 0 && (
            <span className="font-sans text-[12px] text-[var(--muted)]">
              {outstanding} field{outstanding === 1 ? "" : "s"} still need
              {outstanding === 1 ? "s" : ""} a decision
            </span>
          )}
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirm}
            className="font-sans text-[13px] leading-none rounded-[3px] border border-[var(--ink)] bg-[var(--ink)] px-3.5 py-2 text-[var(--paper)] transition-opacity duration-[120ms] disabled:cursor-not-allowed disabled:border-[var(--rule)] disabled:bg-transparent disabled:text-[var(--muted)] cursor-pointer"
          >
            {confirmLabel} →
          </button>
        </div>
      </div>
    </div>
  );
}

function LedgerRow({
  entry,
  fieldBySpanStart,
  onActivate,
  activeField,
}: {
  entry: LedgerEntry;
  fieldBySpanStart: Map<number, FieldKey>;
  onActivate: (key: FieldKey | null) => void;
  activeField: FieldKey | null;
}) {
  const rejected = entry.verdict === "rejected";
  // Accepted rows point at a span in the note; rejected ones point at nothing,
  // which is the whole reason they were dropped.
  const linked =
    entry.span === null
      ? undefined
      : fieldBySpanStart.get(entry.span.start);
  const active = linked !== undefined && linked === activeField;

  return (
    <tr
      className="border-b border-[var(--rule)] align-top transition-colors duration-[120ms]"
      tabIndex={linked === undefined ? undefined : 0}
      aria-label={
        linked === undefined
          ? undefined
          : `${entry.verdict}: ${entry.field_key} from the note`
      }
      style={{
        backgroundColor: active
          ? "color-mix(in srgb, var(--ink) 5%, transparent)"
          : undefined,
      }}
      onMouseEnter={() => linked !== undefined && onActivate(linked)}
      onMouseLeave={() => linked !== undefined && onActivate(null)}
      onFocus={() => linked !== undefined && onActivate(linked)}
      onBlur={() => linked !== undefined && onActivate(null)}
    >
      <td
        className="py-2 pr-4 whitespace-nowrap"
        style={{ color: rejected ? "var(--conflict)" : "var(--muted)" }}
      >
        {entry.verdict}
      </td>
      <td
        className="py-2 pr-4 whitespace-nowrap"
        style={{ color: rejected ? "var(--conflict)" : "var(--ink)" }}
      >
        {entry.field_key}
      </td>
      <td
        className="py-2 pr-4 whitespace-nowrap"
        style={{ color: rejected ? "var(--conflict)" : "var(--ink)" }}
      >
        {entry.value}
      </td>
      <td className="py-2 pr-4 text-[var(--muted)]">
        &ldquo;{entry.quote}&rdquo;
      </td>
      <td
        className="py-2 whitespace-nowrap"
        style={{ color: rejected ? "var(--conflict)" : "var(--muted)" }}
      >
        {entry.reason ?? "—"}
      </td>
    </tr>
  );
}
