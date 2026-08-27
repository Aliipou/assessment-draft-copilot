# Assessment Draft Copilot

A prototype that turns a free-text clinical shift note into a structured care-assessment draft,
where the language model is never permitted to state a value — only to point at the words in the
note that a clinician should look at.

**Live demo:** https://assessment-draft-copilot.vercel.app
**Built in:** one evening, August 2026

---

## Not an interRAI product

The assessment schema in this prototype is invented. It contains no interRAI items, no interRAI
response scales, and no published scoring algorithm. interRAI instruments are the intellectual
property of interRAI Corporation and are not reproduced here in any form.

All notes are synthetic and were written for this demo. No real or realistic patient data is
present in the repository.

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
2. The value is a member of that field's enum, or inside its integer range. No coercion, no nearest
   match. `a few` is a rejection, not a `3`.
3. The quotation appears in the note, and appears exactly once. Not found, or found twice, and the
   candidate is discarded rather than repaired.
4. A last redundant assertion: the slice of the original note about to be underlined still equals
   the quotation that matched. If the offset map and the match ever disagree, the span is refused.

Candidates that fail are dropped and kept with the reason they were dropped, and the count of them
stays on screen. Fields that end up with no surviving candidate are shown as
`no evidence in this note` rather than guessed at. Fields supported by conflicting evidence are
shown as conflicting, with both quotations, and are never resolved automatically.

Nothing is written anywhere. An accept, an edit or a reject lives in React state for the length of
the session and is gone on reload. A real version would append every decision to a table and never
update a row, because in a care record the history of who changed what is the record.

---

## Why there is still a verification layer when the model has a JSON schema

Structured Outputs constrain decoding, so with `strict: true` the model cannot return a malformed
object, an unexpected property, or a field key outside the enum. That is a guarantee about the
shape of the output, not about its truth. A perfectly well-formed candidate can carry a quotation
that does not appear in the note at all. Structured Outputs remove the parsing layer. They do not
remove the verification layer, and the verification layer is the project.

---

## The two permitted normalisations

Before matching, both the note and the quotation get `String.normalize("NFC")` and whitespace runs
collapsed to a single space, non-breaking space included. NFC is not cosmetic: Finnish `ä` and `ö`
can arrive composed from one side and decomposed from the other, look identical on screen, and
compare unequal. Nothing else is permitted — no fuzzy matching, no Levenshtein, no similarity
threshold, no case folding — because the moment approximate matching is accepted, the claim that
every value is anchored to literal text in the note stops being true, and that claim is the entire
point. The span offsets the verifier returns index into the original note text rather than the
normalised copy, so what is underlined on screen is the real text.

---

## Why the model is not asked for character offsets

It will produce numbers that look plausible and are wrong. The model returns the quoted text; the
server locates it. If the quotation cannot be found, or is found more than once, the candidate is
discarded rather than repaired.

## Why there is no confidence score

A self-reported confidence number is not auditable. The three-state outcome here is derived from
whether evidence survived verification, which is.

---

## What verification actually rejected

Across the six seed notes and three deliberately adversarial pasted ones — clinical shorthand,
dense paraphrase-bait prose, and a note full of typos and doubled spaces — the model produced
twenty-odd candidates and verification rejected none of them. With constrained decoding and a
prompt that insists on a copied clause, this model quotes faithfully.

That is a result, not a broken counter, and it is the reason the panel at the bottom of the page
is a ledger rather than a list of failures. It shows every candidate with the verdict verification
reached on it, so a run where nothing was dropped still shows the check running on all of them.
The reject count sits next to it and is on screen at all times, including when it is zero.

Two caveats. Nine notes is not a measurement, and a rejection rate of zero on nine notes is not
evidence of a rejection rate of zero. And the check that never fires is still the check that has
to be there — the failure it guards against is a fabricated quotation, which is exactly the
failure a well-behaved run gives you no evidence about.

---

## Stack

Next.js 16 (App Router, TypeScript strict) · React 19 · Zod · Groq, model `openai/gpt-oss-120b`,
server-side only, called through the `openai` SDK against `https://api.groq.com/openai/v1` at
`temperature: 0` · Vitest · Vercel, functions pinned to `arn1`

The model is called with Structured Outputs and `strict: true`: every property required,
`additionalProperties: false`. If a model ever rejects strict mode, the client falls back once to
`json_object` and records on the draft which path produced the output. A malformed body is a
visible error state, never a silent retry, because retrying hides the failure rate.

There is no database. No Postgres, no ORM, no migrations. The seed notes are a TypeScript file, and
the drafts for those notes are pre-generated into `data/drafts.json` and committed.

Note text is never sent to any analytics or error-tracking service. Log lines carry identifiers,
counts and latency only.

---

## Data residency

The Vercel functions are pinned to `arn1` (Stockholm) in `vercel.json`, but Groq inference runs in
the United States, so on the live path the note text leaves the EU. That is acceptable here only
because every note in this repository is synthetic and invented. A production version serving
Finnish and Swiss care providers could not use this path; it would need Azure OpenAI in Sweden
Central, or a self-hosted model, for exactly that reason. This is a limitation and it is written
down as one.

---

## Running it

```bash
cp .env.example .env.local     # GROQ_API_KEY
npm install
npm run pregen                 # generates data/drafts.json for the six seed notes
npm run dev
npm test                       # 11 tests, all on the verification layer
```

`GROQ_API_KEY` is needed by `npm run pregen` and by the pasted-note path. The tests need nothing;
the verification layer has no I/O.

---

## Seed notes

Six invented notes, each exercising a different part of the verification layer:

- **Note 1** is the happy path, in English. A transfer with one carer, dressing half done, a full
  breakfast eaten unaided.
- **Note 2** is a Finnish night shift, with `ä` and `ö` inside the spans that get quoted. Offset
  arithmetic on non-ASCII is where this kind of code actually breaks.
- **Note 3** hedges throughout — "seemed a little unsteady", "possibly slightly less appetite".
  Most fields correctly return no evidence.
- **Note 4** contradicts itself. The client walks to the bathroom unaided early on; later a carer
  walks them along the same corridor with a hand under one arm. Produces a conflicting field with
  both quotations shown.
- **Note 5** is about a broken window latch and a visitor who came on the wrong day. Every field
  returns empty; nothing is invented.
- **Note 6** is a long handover with the heating, an agency carer and a missed pharmacy delivery on
  top, and the transfer, the dropped appetite and a fall buried in the middle of it.

Notes 3, 4 and 5 are there to make the system fail visibly. Zero proposed fields on note 5 is the
strongest single thing in the demo.

---

## Why the seeded notes are pre-generated

A demo link that calls the model on every click can be rate-limited while someone is watching it.
So `npm run pregen` generates and verifies a draft for each of the six seed notes once, ahead of
time, and writes `data/drafts.json`, which is committed; clicking a seeded note reads that file and
returns immediately, with nothing upstream left to fail. Only a pasted note reaches the model live,
and that path is limited to eight calls a minute per IP address. The limiter is in memory and per
instance, which is enough for a demo link and not enough for production, where it would need an
external store shared across instances.

---

## What this does not do

- No authentication, authorisation, or multi-tenancy. A real version would need per-organisation
  isolation at the row level, not at the application level.
- No persistence. Clinician decisions live in React state for one session and are gone on reload.
  A real version would append them to a table that is never updated and never deleted from.
- No EHR integration.
- No care-plan generation, and no clinical recommendation of any kind. The output is a
  transcription aid.
- No accuracy figures are claimed. Six notes is not an evaluation set. A real evaluation would
  need a held-out set annotated by clinicians and per-field agreement measured against them.
- Not production-ready. Before it could be, it would need the items above plus audit-log
  immutability guarantees at the database level, a retention policy, a rate limiter with a shared
  store, inference inside the EU, and a documented process for handling a model version change.

---

## Notes on the .NET equivalent

The verification layer is a pure function with no I/O — no database, no network, no file system. It
ports directly to a C# class with the same eleven unit tests in xUnit and no dependencies, and
rather than assert that, the port is in this repository under `dotnet/`. Run `cd dotnet && dotnet
test`: eleven tests, zero package references in the library project, same verdicts and same offsets
as the TypeScript.

Porting it surfaced one thing worth knowing. The .NET default for `string.IndexOf(string)` is
culture-sensitive, so a direct transliteration can report that a quotation appears in a note when
it does not. Every comparison in the port passes `StringComparison.Ordinal` explicitly.

The Route Handler maps to a Minimal API endpoint. The Zod schema maps to a record type deserialised
with `System.Text.Json` configured to reject unknown members, which gives the same fail-closed
behaviour on unexpected model output.

This runs on Vercel rather than Azure App Service because of the deploy target available for a
one-evening build, not because of anything in the architecture.
