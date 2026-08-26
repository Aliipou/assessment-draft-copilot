import { z } from "zod";

/**
 * The assessment schema in this prototype is INVENTED.
 * It contains no interRAI items, no interRAI response scales and no published
 * scoring algorithm. See README.
 */

export const FIELD_KEYS = [
  "mobility_indoors",
  "transfer_bed_chair",
  "dressing",
  "eating",
  "orientation_time_place",
  "mood_low_indicators",
  "nutrition_intake_change",
  "falls_last_30_days",
] as const;

export type FieldKey = (typeof FIELD_KEYS)[number];

type EnumFieldDef = {
  key: FieldKey;
  type: "enum";
  values: readonly string[];
};

type IntegerFieldDef = {
  key: FieldKey;
  type: "integer";
  min: number;
  max: number;
};

export type FieldDef = EnumFieldDef | IntegerFieldDef;

const ADL = ["independent", "supervision", "assistance", "dependent"] as const;

export const FIELDS: Record<FieldKey, FieldDef> = {
  mobility_indoors: { key: "mobility_indoors", type: "enum", values: ADL },
  transfer_bed_chair: { key: "transfer_bed_chair", type: "enum", values: ADL },
  dressing: { key: "dressing", type: "enum", values: ADL },
  eating: { key: "eating", type: "enum", values: ADL },
  orientation_time_place: {
    key: "orientation_time_place",
    type: "enum",
    values: ["oriented", "intermittent", "disoriented"],
  },
  mood_low_indicators: {
    key: "mood_low_indicators",
    type: "enum",
    values: ["none", "occasional", "frequent"],
  },
  nutrition_intake_change: {
    key: "nutrition_intake_change",
    type: "enum",
    values: ["stable", "reduced", "markedly_reduced"],
  },
  falls_last_30_days: {
    key: "falls_last_30_days",
    type: "integer",
    min: 0,
    max: 30,
  },
};

/** Allowed values for a field, as strings, for use in selects. */
export function allowedValues(key: FieldKey): string[] {
  const def = FIELDS[key];
  if (def.type === "enum") return [...def.values];
  const out: string[] = [];
  for (let i = def.min; i <= def.max; i++) out.push(String(i));
  return out;
}

/* -------------------------------------------------------------------------- */
/* What the model is allowed to return                                        */
/* -------------------------------------------------------------------------- */

/**
 * Note what is missing: no confidence score, no free-text summary and no
 * character offsets. Offsets are located server-side; a model asked for them
 * returns numbers that look right and are wrong.
 */
export const Candidate = z.object({
  field_key: z.string(),
  quote: z.string(),
  value: z.string(),
});
export type Candidate = z.infer<typeof Candidate>;

export const ModelOutput = z.object({
  candidates: z.array(Candidate).max(24),
});
export type ModelOutput = z.infer<typeof ModelOutput>;

/* -------------------------------------------------------------------------- */
/* What verification produces                                                 */
/* -------------------------------------------------------------------------- */

export type FieldState = "proposed" | "insufficient_evidence" | "conflicting";

/** Offsets index into the ORIGINAL note body, not a normalised copy. */
export type VerifiedSpan = {
  start: number;
  end: number;
  text: string;
  value: string;
};

export type FieldResult = {
  field_key: FieldKey;
  state: FieldState;
  /** null unless state === "proposed" */
  value: string | null;
  spans: VerifiedSpan[];
};

export type RejectReason =
  | "unknown_field"
  | "value_not_in_enum"
  | "quote_not_found"
  | "quote_ambiguous";

export type Rejection = {
  /** Kept exactly as the model sent it, even when it is not a known field. */
  field_key: string;
  quote: string;
  value: string;
  reason: RejectReason;
};

/**
 * One row per candidate the model produced, with the verdict verification
 * reached on it.
 *
 * The rejection list alone is empty whenever the model behaves, which hides the
 * fact that every candidate was checked. The ledger shows the check running on
 * all of them, so "0 dropped" reads as a result rather than as an absence.
 */
export type LedgerEntry = {
  /** As the model sent it — may not be a known field key. */
  field_key: string;
  value: string;
  quote: string;
  verdict: "accepted" | "rejected";
  /** null when accepted. */
  reason: RejectReason | null;
  /** null when rejected. */
  span: VerifiedSpan | null;
};

export type VerifyResult = {
  /** Always all eight fields, in FIELD_KEYS order. */
  fields: FieldResult[];
  /** Never silently dropped. Showing these is half the demo. */
  rejected: Rejection[];
  /** Every candidate, accepted or rejected, in the order the model returned them. */
  ledger: LedgerEntry[];
};

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

export type DraftResponse = {
  note_id: string | null;
  /**
   * The exact note text the span offsets index into. The client renders this
   * string and slices it directly — it must not re-normalise or re-wrap it.
   */
  body: string;
  result: VerifyResult;
  model: string;
  prompt_version: string;
  latency_ms: number;
  /** "json_schema" when strict structured outputs were used, else "json_object". */
  decoding: "json_schema" | "json_object" | "pregenerated";
  raw: string;
};

export type ApiErrorKind =
  | "rate_limited"
  | "invalid_json"
  | "upstream"
  | "bad_request";

export type ApiError = {
  error: string;
  kind: ApiErrorKind;
  status: number;
};
