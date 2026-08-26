import { readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import type { ApiError, DraftResponse, VerifyResult } from "@/lib/schema";
import { generateCandidates, ModelError } from "@/lib/groq";
import { verify } from "@/lib/verify";
import { getSeedNote } from "@/lib/seeds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_BODY = 20;
const MAX_BODY = 6000;

/* -------------------------------------------------------------------------- */
/* Pre-generated drafts                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Seeded notes are generated once by scripts/pregen.ts and committed. Clicking a
 * seed note in the demo reads this file: instant, and no API call to fail or be
 * rate-limited while someone is watching. Only pasted notes hit the model live.
 */
type PregeneratedDraft = {
  body: string;
  result: VerifyResult;
  model: string;
  prompt_version: string;
  latency_ms: number;
  raw: string;
};

let pregenCache: Record<string, PregeneratedDraft> | null = null;

function pregenerated(noteId: string): PregeneratedDraft | undefined {
  if (pregenCache === null) {
    try {
      const file = path.join(process.cwd(), "data", "drafts.json");
      pregenCache = JSON.parse(readFileSync(file, "utf8")) as Record<
        string,
        PregeneratedDraft
      >;
    } catch {
      pregenCache = {};
    }
  }
  return pregenCache[noteId];
}

/* -------------------------------------------------------------------------- */
/* Rate limiting                                                              */
/* -------------------------------------------------------------------------- */

/**
 * In-memory and per-instance, which is enough for a public demo link. A real
 * deployment needs an external store; the README says so.
 */
const WINDOW_MS = 60_000;
const MAX_LIVE_CALLS = 8;
const buckets = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (buckets.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_LIVE_CALLS) {
    buckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  buckets.set(ip, hits);
  return false;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "local";
}

/* -------------------------------------------------------------------------- */
/* Handler                                                                    */
/* -------------------------------------------------------------------------- */

function fail(kind: ApiError["kind"], error: string, status: number) {
  return NextResponse.json<ApiError>({ error, kind, status }, { status });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail("bad_request", "Request body was not valid JSON.", 400);
  }

  const noteId = readString(payload, "note_id");
  const pastedBody = readString(payload, "body");

  /* ---- seeded note: served from the pre-generated file ---- */

  if (noteId) {
    const seed = getSeedNote(noteId);
    if (!seed) return fail("bad_request", "Unknown note.", 404);

    const cached = pregenerated(noteId);
    if (cached) {
      return NextResponse.json<DraftResponse>({
        note_id: noteId,
        body: cached.body,
        result: cached.result,
        model: cached.model,
        prompt_version: cached.prompt_version,
        latency_ms: cached.latency_ms,
        decoding: "pregenerated",
        raw: cached.raw,
      });
    }
    return generate(request, seed.body, noteId);
  }

  /* ---- pasted note: generated live ---- */

  if (!pastedBody) {
    return fail("bad_request", "Send either note_id or body.", 400);
  }
  const trimmed = pastedBody.trim();
  if (trimmed.length < MIN_BODY) {
    return fail(
      "bad_request",
      `A note needs at least ${MIN_BODY} characters.`,
      400,
    );
  }
  if (trimmed.length > MAX_BODY) {
    return fail(
      "bad_request",
      `A note can be at most ${MAX_BODY} characters.`,
      400,
    );
  }
  return generate(request, trimmed, null);
}

async function generate(request: Request, body: string, noteId: string | null) {
  if (rateLimited(clientIp(request))) {
    return fail("rate_limited", "Too many requests. Wait a minute and try again.", 429);
  }

  try {
    const generation = await generateCandidates(body);
    const result = verify(body, generation.candidates);

    // Identifiers only. Note text never reaches a log line.
    console.log(
      `[draft] note=${noteId ?? "pasted"} model=${generation.model} prompt=${generation.prompt_version} decoding=${generation.decoding} latency=${generation.latency_ms}ms proposed=${result.fields.filter((f) => f.state === "proposed").length} rejected=${result.rejected.length}`,
    );

    return NextResponse.json<DraftResponse>({
      note_id: noteId,
      body,
      result,
      model: generation.model,
      prompt_version: generation.prompt_version,
      latency_ms: generation.latency_ms,
      decoding: generation.decoding,
      raw: generation.raw,
    });
  } catch (err) {
    if (err instanceof ModelError) {
      switch (err.kind) {
        case "rate_limited":
          return fail(
            "rate_limited",
            "Too many requests. Wait a minute and try again.",
            429,
          );
        case "invalid_json":
          return fail(
            "invalid_json",
            "The model returned output that did not match the schema. Try generating again.",
            502,
          );
        case "missing_key":
          return fail("upstream", "The service is not configured.", 500);
        default:
          return fail(
            "upstream",
            "The model provider did not respond. Try generating again.",
            502,
          );
      }
    }
    return fail(
      "upstream",
      "The model provider did not respond. Try generating again.",
      502,
    );
  }
}

function readString(payload: unknown, key: string): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}
