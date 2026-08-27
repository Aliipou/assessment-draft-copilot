"use client";

import type { FieldKey } from "@/lib/schema";
import {
  STATE_COLOR,
  STATE_WORD,
  spanDelayMs,
  type MarkedSpan,
  type NoteModel,
} from "./note-model";

type Props = {
  model: NoteModel;
  activeField: FieldKey | null;
  onActivate: (key: FieldKey | null) => void;
};

/** Text between spans. Paragraphs use white-space: pre-line, so a single \n
 *  inside the body renders as a line break without any extra markup. */
function Plain({ text }: { text: string }) {
  return <>{text}</>;
}

function Mark({
  span,
  text,
  active,
  onActivate,
}: {
  span: MarkedSpan;
  text: string;
  active: boolean;
  onActivate: (key: FieldKey | null) => void;
}) {
  const weight = span.state === "conflicting" ? "mark-2" : "mark-1";
  return (
    <mark
      className={`mark ${weight}`}
      data-span-id={span.id}
      data-field-key={span.fieldKey}
      data-active={active}
      style={{
        ["--u" as string]: STATE_COLOR[span.state],
        animationDelay: `${spanDelayMs(span)}ms`,
      }}
      tabIndex={0}
      aria-label={`Evidence for ${span.fieldKey}, ${STATE_WORD[span.state]}, value ${span.value}`}
      onMouseEnter={() => onActivate(span.fieldKey)}
      onMouseLeave={() => onActivate(null)}
      onFocus={() => onActivate(span.fieldKey)}
      onBlur={() => onActivate(null)}
    >
      {text}
    </mark>
  );
}

export default function NoteReader({ model, activeField, onActivate }: Props) {
  return (
    <div className="note-prose text-[var(--ink)]">
      {model.paragraphs.map((paragraph) => (
        <p key={paragraph.key}>
          {paragraph.segments.map((segment) =>
            segment.kind === "text" ? (
              <Plain key={segment.key} text={segment.text} />
            ) : (
              <Mark
                key={segment.key}
                span={segment.span}
                text={segment.text}
                active={activeField === segment.span.fieldKey}
                onActivate={onActivate}
              />
            ),
          )}
        </p>
      ))}
    </div>
  );
}
