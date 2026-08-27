"use client";

import { useId, useState } from "react";
import { allowedValues, type FieldKey, type FieldResult } from "@/lib/schema";
import {
  STATE_COLOR,
  STATE_WORD,
  type Decision,
  type DecisionAction,
} from "./note-model";

type Props = {
  field: FieldResult;
  decision: Decision | undefined;
  active: boolean;
  delayMs: number;
  marginTop: number;
  onActivate: (key: FieldKey | null) => void;
  onDecide: (key: FieldKey, decision: Decision | undefined) => void;
  registerCard: (key: FieldKey, el: HTMLElement | null) => void;
};

const BTN =
  "font-sans text-[12px] leading-none px-2.5 py-1.5 rounded-[3px] border border-[var(--rule-strong)] " +
  "bg-transparent text-[var(--ink)] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] " +
  "transition-colors duration-[120ms] cursor-pointer";

const SELECT =
  "font-mono text-[13px] w-full rounded-[3px] border border-[var(--rule-strong)] " +
  "bg-[color-mix(in_srgb,var(--paper)_60%,#fff)] text-[var(--ink)] px-2 py-1.5";

/** Small mono label used for field keys, values and reasons. */
function Key({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-[13px] text-[var(--ink)]">{children}</span>
  );
}

export default function RailCard({
  field,
  decision,
  active,
  delayMs,
  marginTop,
  onActivate,
  onDecide,
  registerCard,
}: Props) {
  const [editing, setEditing] = useState(false);
  const groupId = useId();
  const color = STATE_COLOR[field.state];
  const options = allowedValues(field.field_key);

  const decide = (action: DecisionAction, value: string | null) =>
    onDecide(field.field_key, { action, value });

  return (
    <article
      ref={(el) => {
        registerCard(field.field_key, el);
      }}
      className="rail-card border border-[var(--rule)] border-l-2 bg-[color-mix(in_srgb,var(--paper)_50%,#fff)] rounded-[3px] px-3 py-2.5 transition-colors duration-[120ms]"
      style={{
        borderLeftColor: color,
        marginTop,
        animationDelay: `${delayMs}ms`,
        backgroundColor: active
          ? "color-mix(in srgb, var(--ink) 5%, #fff)"
          : undefined,
      }}
      data-field-key={field.field_key}
      tabIndex={0}
      aria-label={`${field.field_key}, ${STATE_WORD[field.state]}`}
      onMouseEnter={() => onActivate(field.field_key)}
      onMouseLeave={() => onActivate(null)}
      onFocus={() => onActivate(field.field_key)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onActivate(null);
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <Key>{field.field_key}</Key>
        <span
          className="font-mono text-[10px] uppercase tracking-[0.06em] shrink-0"
          style={{ color }}
        >
          {STATE_WORD[field.state]}
        </span>
      </div>

      {/* ---------------------------------------------------------------- */}
      {field.state === "proposed" && (
        <div className="mt-1.5">
          {editing ? (
            <select
              className={SELECT}
              defaultValue={decision?.value ?? field.value ?? ""}
              aria-label={`Value for ${field.field_key}`}
              onChange={(e) => {
                const next = e.target.value;
                setEditing(false);
                decide(next === field.value ? "accepted" : "edited", next);
              }}
            >
              {options.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          ) : (
            <p
              className="font-mono text-[15px]"
              style={{ color: decision?.action === "rejected" ? "var(--muted)" : color }}
            >
              {decision?.action === "rejected" ? (
                <s>{field.value ?? ""}</s>
              ) : (
                (decision?.value ?? field.value ?? "")
              )}
            </p>
          )}

          {decision === undefined ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className={BTN}
                onClick={() => decide("accepted", field.value)}
              >
                Accept
              </button>
              <button
                type="button"
                className={BTN}
                onClick={() => setEditing(true)}
              >
                Edit
              </button>
              <button
                type="button"
                className={BTN}
                onClick={() => decide("rejected", null)}
              >
                Reject
              </button>
            </div>
          ) : (
            <ActedOn
              action={decision.action}
              onUndo={() => {
                setEditing(false);
                onDecide(field.field_key, undefined);
              }}
            />
          )}
        </div>
      )}

      {/* ---------------------------------------------------------------- */}
      {field.state === "insufficient_evidence" && (
        <div className="mt-1.5">
          <p className="font-sans text-[13px] text-[var(--muted)]">
            no evidence in this note
          </p>
          <select
            className={`${SELECT} mt-2`}
            value={decision?.value ?? ""}
            aria-label={`Fill in ${field.field_key} manually`}
            onChange={(e) => {
              const next = e.target.value;
              if (next === "") onDecide(field.field_key, undefined);
              else decide("filled_manually", next);
            }}
          >
            <option value="">leave blank</option>
            {options.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          {decision !== undefined && (
            <p className="mt-1.5 font-mono text-[11px] text-[var(--muted)]">
              filled_manually · not from this note
            </p>
          )}
        </div>
      )}

      {/* ---------------------------------------------------------------- */}
      {field.state === "conflicting" && (
        <div className="mt-1.5">
          <p className="font-sans text-[13px] text-[var(--muted)]">
            The note supports more than one value. Choose which one the record
            should carry.
          </p>
          <fieldset className="mt-2 border-0 p-0 m-0">
            <legend className="sr-only">
              Choose a value for {field.field_key}
            </legend>
            {distinctValues(field).map((value) => {
              const id = `${groupId}-${value}`;
              const checked = decision?.value === value;
              return (
                <label
                  key={value}
                  htmlFor={id}
                  className="mt-1.5 flex gap-2 cursor-pointer rounded-[3px] border border-[var(--rule-strong)] p-2"
                  style={
                    checked
                      ? { borderColor: color }
                      : undefined
                  }
                >
                  <input
                    id={id}
                    type="radio"
                    name={groupId}
                    value={value}
                    checked={checked}
                    className="mt-0.5 accent-[var(--conflict)]"
                    onChange={() => decide("accepted", value)}
                  />
                  <span className="min-w-0">
                    <span className="font-mono text-[13px]" style={{ color }}>
                      {value}
                    </span>
                    {quotesFor(field, value).map((quote, i) => (
                      <span
                        key={i}
                        className="mt-1 block font-serif text-[13px] leading-snug text-[var(--muted)]"
                      >
                        &ldquo;{quote}&rdquo;
                      </span>
                    ))}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {decision === undefined ? (
            <button
              type="button"
              className={`${BTN} mt-2`}
              onClick={() => decide("rejected", null)}
            >
              Reject both
            </button>
          ) : (
            <ActedOn
              action={decision.action}
              onUndo={() => onDecide(field.field_key, undefined)}
            />
          )}
        </div>
      )}
    </article>
  );
}

function ActedOn({
  action,
  onUndo,
}: {
  action: DecisionAction;
  onUndo: () => void;
}) {
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <span className="font-mono text-[11px] text-[var(--muted)]">
        {action}
      </span>
      <button type="button" className={BTN} onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}

/** Distinct candidate values across the field's spans, in document order. */
function distinctValues(field: FieldResult): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const span of [...field.spans].sort((a, b) => a.start - b.start)) {
    if (seen.has(span.value)) continue;
    seen.add(span.value);
    out.push(span.value);
  }
  return out;
}

function quotesFor(field: FieldResult, value: string): string[] {
  return field.spans.filter((s) => s.value === value).map((s) => s.text);
}
