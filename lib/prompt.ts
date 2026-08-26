import { FIELDS, FIELD_KEYS } from "./schema";

/**
 * Stored on every draft, so any output can be traced back to the exact prompt
 * and model version that produced it.
 *
 * v1 → v2: added per-field scope lines, a rule that hedged language is not
 * evidence, and a per-field whole-note sweep for contradictions. v1 anchored
 * "Might have needed a hand getting out of the chair" as assistance, and
 * resolved a self-contradicting note by filing the two halves under two
 * different fields so that nothing ever conflicted.
 */
export const PROMPT_VERSION = "v2";

/** What each invented field covers, and what it does not. */
const FIELD_SCOPE: Record<string, string> = {
  mobility_indoors:
    "walking and moving around indoors, including any walking aid or carer alongside",
  transfer_bed_chair:
    "moving between bed and chair only — not walking, not standing at a sink",
  dressing: "putting on or taking off clothing",
  eating:
    "the physical act of eating a meal that is in front of them — not how much they ate",
  orientation_time_place:
    "whether they know where they are and what time or day it is",
  mood_low_indicators: "expressed low mood, tearfulness, withdrawal",
  nutrition_intake_change:
    "a change in how much they are eating or drinking compared with before",
  falls_last_30_days:
    "a count of falls, only when the note states or clearly implies a number",
};

function fieldTable(): string {
  return FIELD_KEYS.map((key) => {
    const def = FIELDS[key];
    const scope = FIELD_SCOPE[key];
    if (def.type === "enum") {
      return `- ${key} (${scope})\n  one of: ${def.values.join(", ")}`;
    }
    return `- ${key} (${scope})\n  a whole number from ${def.min} to ${def.max}, written as digits`;
  }).join("\n");
}

/**
 * The schema lives in the system message. The user message contains the note
 * and nothing else.
 */
export function systemPrompt(): string {
  return `You extract candidate evidence from a free-text care shift note.

You are not filling in a form. You are pointing at the words in the note that a
clinician should look at. You never state a value that the note does not state.

For each field below, return a candidate only if the note contains words that
support it. A candidate is a field key, a value from that field's allowed list,
and a quotation copied from the note.

Fields, what each one covers, and their allowed values:
${fieldTable()}

Rules:
1. The quote must be copied from the note character for character. Do not
   correct spelling, expand abbreviations, translate, re-punctuate or tidy it.
2. Quote a complete clause — enough words that a reader who saw only the quote
   would agree with the value. Never quote a single word or a bare fragment.
   Prefer a span that appears only once in the note.
3. If the note does not address a field, return no candidate for that field.
   Do not guess and do not infer from what is usually true.
4. Hedged language is not evidence. If the strongest thing the note says about a
   field is qualified — "seemed", "possibly", "might have", "may have", "I think",
   "a bit", "either way", "as far as I saw" — then the note does not establish a
   value, and you must return no candidate for that field. A hedge that you can
   quote is still a hedge. This is the most common mistake on this task: leaving
   a field empty is the correct answer far more often than it feels.
5. Before you decide any field, read the WHOLE note for that field. A note often
   describes the same thing twice, in different places, and disagrees with
   itself. When two passages support different values for the same field, return
   one candidate for each passage and do not attempt to resolve them. Do not
   choose the later one, the more cautious one, or the more likely one. Do not
   avoid the disagreement by assigning the two passages to two different fields —
   check the field scope above and put each passage under the field it actually
   belongs to, even when that produces a contradiction.
6. The value must be one of the allowed values for that field, exactly as
   written above. Never invent a value and never approximate one.
7. Return at most 24 candidates.

Return JSON only. No prose, no explanation, no markdown fences.`;
}

export function userPrompt(noteBody: string): string {
  return `Note:\n\n${noteBody}`;
}

/** Strip markdown fences defensively — the fallback path can produce them. */
export function stripFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}
