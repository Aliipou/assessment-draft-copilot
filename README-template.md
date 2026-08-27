# Assessment Draft Copilot

A prototype that turns a free-text clinical shift note into a structured care-assessment draft,
where the language model is never permitted to state a value — only to point at the words in the
note that a clinician should look at.

**Live demo:** <URL>
**Built in:** one evening, August 2026

---

## Not an interRAI product

The assessment schema in this prototype is invented. It contains no interRAI items, no interRAI
response scales, and no published scoring algorithm. interRAI instruments are the intellectual
property of interRAI Corporation and are not reproduced here in any form.

All notes are synthetic and were written for this demo. No real or realistic patient data is
present in the repository or the database.

---

## The idea

Structured assessment data has to come from somewhere, and today it usually comes from a person
reading their own free-text note and re-entering it into a form. That is a good task for a model
and a bad task to trust a model with.

So the model does not fill the form. It returns candidate evidence: a field, a value, and an exact
quotation from the note. Server-side code then verifies each candidate before anything reaches the
clinician.

Verification, in order:

1. The field exists in the schema.
2. The value is a member of that field's enum. No coercion, no nearest match.
3. The quotation appears in the note, verbatim, exactly once.

Candidates that fail are dropped and stored with the reason they were dropped. Fields that end up
with no surviving candidate are shown as `no evidence in this note` rather than guessed at.

Fields supported by conflicting evidence are shown as conflicting, with both quotations, and are
never resolved automatically.

Nothing is saved without an explicit clinician decision, and decisions are appended, never updated.

---

## Why the model is not asked for character offsets

It will produce numbers that look plausible and are wrong. The model returns the quoted text; the
server locates it. If the quotation cannot be found, or is found more than once, the candidate is
discarded rather than repaired.

## Why there is no confidence score

A self-reported confidence number is not auditable. The three-state outcome here is derived from
whether evidence survived verification, which is.

---

## Stack

Next.js 15 (App Router, TypeScript strict) · Neon Postgres, EU region · Drizzle · Zod ·
Anthropic API, server-side only, `temperature: 0` · Vitest · Vercel, functions pinned to `arn1`

Note text is never sent to any analytics or error-tracking service. Only identifiers are logged.

---

## Running it

```bash
npm install
cp .env.example .env.local     # DATABASE_URL, ANTHROPIC_API_KEY
npm run db:push
npm run db:seed
npm run dev
npm test
```

---

## Seed notes

Six invented notes. Three of them exist to make the system fail visibly:

- **Note 3** hedges throughout. Most fields correctly return no evidence.
- **Note 4** contradicts itself. Produces a conflicting field with both quotations shown.
- **Note 5** is about a broken window. Every field returns empty; nothing is invented.

---

## What this does not do

- No authentication, authorisation, or multi-tenancy. A real version would need per-organisation
  isolation at the row level, not at the application level.
- No EHR integration.
- No care-plan generation, and no clinical recommendation of any kind. The output is a
  transcription aid.
- No accuracy figures are claimed. Six notes is not an evaluation set. A real evaluation would
  need a held-out set annotated by clinicians and per-field agreement measured against them.
- Not production-ready. Before it could be, it would need the items above plus audit-log
  immutability guarantees at the database level, a retention policy, and a documented process for
  handling a model version change.

---

## Notes on the .NET equivalent

The verification layer is a pure function with no I/O. It ports directly to a C# class with the
same nine unit tests in xUnit and no dependencies.

The API route maps to a Minimal API endpoint. The Zod schema maps to a record type deserialised
with `System.Text.Json` configured to reject unknown members, which gives the same fail-closed
behaviour on unexpected model output.

This runs on Vercel rather than Azure App Service because of the deploy target available for a
one-evening build, not because of anything in the architecture.
