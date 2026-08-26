import OpenAI from "openai";
import { Candidate, FIELD_KEYS, ModelOutput } from "./schema";
import { PROMPT_VERSION, stripFences, systemPrompt, userPrompt } from "./prompt";

export const MODEL = "openai/gpt-oss-120b";

/** Groq speaks the OpenAI wire format, so the OpenAI SDK is the client. */
function client(): OpenAI {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new ModelError("missing_key", "GROQ_API_KEY is not set.");
  return new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
}

export class ModelError extends Error {
  constructor(
    readonly kind: "missing_key" | "rate_limited" | "upstream" | "invalid_json",
    message: string,
  ) {
    super(message);
    this.name = "ModelError";
  }
}

/**
 * Strict structured outputs: every property is required and additionalProperties
 * is false, which is what constrained decoding demands.
 *
 * This guarantees the SHAPE of the output. It does not guarantee its truth — the
 * model can still emit a perfectly well-formed quotation that is not in the
 * note. That is what lib/verify.ts is for.
 */
const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          field_key: { type: "string", enum: [...FIELD_KEYS] },
          value: { type: "string" },
          quote: { type: "string" },
        },
        required: ["field_key", "value", "quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["candidates"],
  additionalProperties: false,
} satisfies Record<string, unknown>;

export type GenerationResult = {
  candidates: Candidate[];
  raw: string;
  model: string;
  prompt_version: string;
  latency_ms: number;
  decoding: "json_schema" | "json_object";
};

export async function generateCandidates(
  noteBody: string,
): Promise<GenerationResult> {
  const openai = client();
  const messages = [
    { role: "system" as const, content: systemPrompt() },
    { role: "user" as const, content: userPrompt(noteBody) },
  ];

  const started = Date.now();
  let raw: string;
  let decoding: "json_schema" | "json_object" = "json_schema";

  try {
    const completion = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "candidates",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
    });
    raw = completion.choices[0]?.message?.content ?? "";
  } catch (err) {
    if (isRateLimit(err)) {
      throw new ModelError("rate_limited", "Groq rate limit reached.");
    }
    // Some models do not support strict mode. Fall back once, to json_object,
    // and record which path produced the output.
    if (!supportsFallback(err)) {
      throw new ModelError("upstream", describe(err));
    }
    decoding = "json_object";
    try {
      const completion = await openai.chat.completions.create({
        model: MODEL,
        temperature: 0,
        messages,
        response_format: { type: "json_object" },
      });
      raw = completion.choices[0]?.message?.content ?? "";
    } catch (err2) {
      if (isRateLimit(err2)) {
        throw new ModelError("rate_limited", "Groq rate limit reached.");
      }
      throw new ModelError("upstream", describe(err2));
    }
  }

  const latency_ms = Date.now() - started;

  // A malformed body is a visible failure, not a silent retry. Retrying here
  // would hide the failure rate, which is the number worth knowing.
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripFences(raw));
  } catch {
    throw new ModelError("invalid_json", "Model returned invalid JSON.");
  }

  const parsed = ModelOutput.safeParse(parsedJson);
  if (!parsed.success) {
    throw new ModelError("invalid_json", "Model output did not match the schema.");
  }

  return {
    candidates: parsed.data.candidates,
    raw,
    model: MODEL,
    prompt_version: PROMPT_VERSION,
    latency_ms,
    decoding,
  };
}

function statusOf(err: unknown): number | undefined {
  if (typeof err === "object" && err !== null && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

function isRateLimit(err: unknown): boolean {
  return statusOf(err) === 429;
}

function supportsFallback(err: unknown): boolean {
  const status = statusOf(err);
  return status === 400 || status === 404 || status === 422;
}

function describe(err: unknown): string {
  const status = statusOf(err);
  const message = err instanceof Error ? err.message : String(err);
  return status ? `Groq returned ${status}: ${message}` : message;
}
