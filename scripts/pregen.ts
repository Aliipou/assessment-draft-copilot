/**
 * Generates a draft for every seed note once, ahead of time, and writes
 * data/drafts.json.
 *
 * Why: a demo link that calls the model on every click can be rate-limited
 * while someone is watching it. Seeded notes are served from this file —
 * instant, and with no failure mode. Only a pasted note hits the model live.
 *
 * Run with: npm run pregen
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateCandidates } from "../lib/groq";
import { verify } from "../lib/verify";
import { SEED_NOTES } from "../lib/seeds";
import type { VerifyResult } from "../lib/schema";

type PregeneratedDraft = {
  body: string;
  result: VerifyResult;
  model: string;
  prompt_version: string;
  latency_ms: number;
  raw: string;
};

async function main() {
  if (!process.env.GROQ_API_KEY) {
    console.error("GROQ_API_KEY is not set. Add it to .env.local.");
    process.exit(1);
  }

  const out: Record<string, PregeneratedDraft> = {};

  for (const note of SEED_NOTES) {
    process.stdout.write(`${note.id} ... `);
    try {
      const generation = await generateCandidates(note.body);
      const result = verify(note.body, generation.candidates);

      out[note.id] = {
        body: note.body,
        result,
        model: generation.model,
        prompt_version: generation.prompt_version,
        latency_ms: generation.latency_ms,
        raw: generation.raw,
      };

      const proposed = result.fields.filter((f) => f.state === "proposed").length;
      const conflicting = result.fields.filter(
        (f) => f.state === "conflicting",
      ).length;
      console.log(
        `${generation.latency_ms}ms · ${proposed} proposed · ${conflicting} conflicting · ${result.rejected.length} rejected · ${generation.decoding}`,
      );
    } catch (err) {
      console.log("FAILED");
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }

    // Space the calls out; the free tier is generous, not unlimited.
    await new Promise((r) => setTimeout(r, 1200));
  }

  const dir = path.join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "drafts.json"),
    JSON.stringify(out, null, 2) + "\n",
    "utf8",
  );
  console.log(`\nWrote data/drafts.json — ${Object.keys(out).length} drafts.`);
}

main();
