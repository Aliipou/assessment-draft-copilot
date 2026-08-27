# Assessment Draft Copilot — Design & Development Plan

Version 1.0 · Owner: Ali Pourrahim · Build window: one evening · Target: Vitec Raisoft

---

## 0. Stack decision, and one thing to be aware of

You are deploying on Vercel. That rules out ASP.NET Core as the backend, so this build is
Next.js + TypeScript rather than C#. Vitec Raisoft's ad lists JavaScript/TypeScript and React
under preferred skills, so this is still on their stack, but it demonstrates the frontend half
rather than the .NET half.

You close that gap in the README, not in the code. Section 11 covers how.

| Layer | Choice | Why this one |
|---|---|---|
| Framework | Next.js 15, App Router, TypeScript strict | Route Handlers give you a real server boundary on Vercel |
| Database | Neon Postgres, EU region (`eu-central-1`) | Serverless driver, no connection-pool problems on Vercel |
| ORM | Drizzle | Schema in TypeScript, no binary engine, cold-starts fast |
| Validation | Zod | Same schema validates model output and API input |
| LLM | Anthropic API, server-side only | `temperature: 0`, structured output |
| Styling | Tailwind + CSS custom properties for the palette | Tokens live in one place |
| Tests | Vitest | Runs in seconds, no config fight |
| Region | Vercel function region `arn1` (Stockholm) or `fra1` | EU data residency, and it is a talking point |

Pin the function region in `vercel.json`. A Finnish healthcare vendor whose customers are in
Finland and Switzerland will notice that you thought about where the compute runs.

---

## 1. What this is

A nurse writes a free-text shift note. Somewhere downstream, a structured care assessment has to
be filled in by hand from that note. This prototype drafts the structured version and asks the
clinician to confirm it.

The interesting part is not the drafting. It is the constraint system around the drafting.

**One-sentence pitch for the call:** free-text note in, structured draft out, where the model is
never allowed to state a value, only to point at the words in the note that a human should look at.

---

## 2. Hard scope boundary

### In scope
- Paste or select a synthetic note
- Generate a draft: 8 fields, each in one of three epistemic states
- Every proposed value anchored to an exact quoted span from the note
- Clinician accepts, edits, or rejects each field
- Append-only audit trail of proposals and decisions
- Six seeded notes, including one ambiguous, one self-contradicting, one in Finnish

### Out of scope, and say so in the README
- Authentication and multi-tenancy
- Real interRAI instruments, item codes, or scoring algorithms
- Any real or realistic patient data
- Care plan generation
- EHR integration
- Mobile layout beyond "does not break"

Scope creep is the main risk tonight. Every hour you spend outside the in-scope list is an hour
not spent on the constraint layer, which is the only part that makes this different from every
other LLM demo.

---

## 3. The legal boundary — read this before you write a line

interRAI assessment instruments are the intellectual property of interRAI Corporation. Vitec
Raisoft licenses them. This is stated publicly on their own materials.

**Do not** name interRAI items, reproduce item wording, reproduce response scales, or implement
any published scoring algorithm (CPS, ADL Hierarchy, MAPLe, or similar), even approximately, even
"just for the demo."

**Do** invent a small generic assessment schema of your own and label it clearly as invented.
Put a line in the UI and the README saying so.

This is not only risk avoidance. Showing that you identified the licensing constraint unprompted
is a stronger signal to a CDO than the app itself. Most candidates would have cloned their product.

---

## 4. Domain model

### 4.1 The assessment schema (invented, generic, 8 fields)

| field_key | type | allowed values |
|---|---|---|
| `mobility_indoors` | enum | `independent`, `supervision`, `assistance`, `dependent` |
| `transfer_bed_chair` | enum | `independent`, `supervision`, `assistance`, `dependent` |
| `dressing` | enum | `independent`, `supervision`, `assistance`, `dependent` |
| `eating` | enum | `independent`, `supervision`, `assistance`, `dependent` |
| `orientation_time_place` | enum | `oriented`, `intermittent`, `disoriented` |
| `mood_low_indicators` | enum | `none`, `occasional`, `frequent` |
| `nutrition_intake_change` | enum | `stable`, `reduced`, `markedly_reduced` |
| `falls_last_30_days` | integer | 0–30 |

Eight fields is deliberate. Four looks like a toy, twenty means you will not finish.

### 4.2 Field state — the three-state rule

Every field resolves to exactly one of:

- `proposed` — one verified span supports one allowed value
- `insufficient_evidence` — no span found, or verification failed
- `conflicting` — two or more verified spans support different values

`insufficient_evidence` is the default. A field becomes `proposed` only by passing verification.

Most demos have one state. The second and third states are what tell a technical interviewer that
you have thought about the failure modes, which is exactly what the job ad asks for under
"Understanding of AI limitations."

### 4.3 Tables

```
notes
  id              uuid pk
  locale          text          -- 'fi' | 'en'
  body            text
  is_synthetic    boolean not null default true
  created_at      timestamptz

drafts
  id              uuid pk
  note_id         uuid fk -> notes
  model           text          -- e.g. 'claude-sonnet-4-6'
  prompt_version  text          -- e.g. 'v3'
  latency_ms      integer
  created_at      timestamptz

field_suggestions
  id              uuid pk
  draft_id        uuid fk -> drafts
  field_key       text
  state           text          -- proposed | insufficient_evidence | conflicting
  proposed_value  text null
  span_start      integer null
  span_end        integer null
  span_text       text null
  reject_reason   text null     -- why verification failed, when it did

decisions
  id              uuid pk
  draft_id        uuid fk -> drafts
  field_key       text
  action          text          -- accepted | edited | rejected
  final_value     text null
  actor           text          -- 'demo-clinician'
  decided_at      timestamptz
```

`decisions` is append-only. Never update a row. Never delete one. In a care record, the history of
who changed what is the record.

---

## 5. The verification layer

This is the core of the project. Write it first, test it first, and be able to describe it from
memory on the phone.

### 5.1 What the model is allowed to return

```ts
const Candidate = z.object({
  field_key: z.enum(FIELD_KEYS),
  quote: z.string().min(3).max(240),   // exact substring of the note
  value: z.string(),                    // must be in the field's enum
});

const ModelOutput = z.object({
  candidates: z.array(Candidate).max(24),
});
```

Note what is missing: no confidence score, no free-text summary, no character offsets.

**Do not ask an LLM for character offsets.** It will produce numbers that look right and are
wrong. Ask for the exact quoted text and locate it yourself with `indexOf`.

### 5.2 Verification steps, in order

For each candidate:

1. `field_key` is in the schema, or drop it.
2. `value` is in that field's allowed enum, or drop it. Never coerce, never fuzzy-match,
   never take the nearest option.
3. `note.body.indexOf(quote)` returns `-1` → drop it, reason `quote_not_found`.
4. The quote appears more than once in the note → drop it, reason `quote_ambiguous`.
5. `note.body.slice(start, start + quote.length) === quote` → this is a redundant assertion and
   you should keep it anyway.

Then group surviving candidates by `field_key`:

- 0 survivors → `insufficient_evidence`
- 1 survivor → `proposed`
- 2+ survivors, all the same value → `proposed`, keep the first span
- 2+ survivors, different values → `conflicting`, keep all spans

Dropped candidates are stored with their `reject_reason`. Do not discard them silently. Being able
to show what the model got wrong and why the system caught it is half the demo.

### 5.3 Tests to write

Nine tests, roughly fifteen minutes. Put them in `lib/verify.test.ts`.

1. Valid candidate becomes `proposed`
2. Unknown `field_key` is dropped
3. Value outside the enum is dropped, field falls to `insufficient_evidence`
4. Quote not present in the note is dropped with reason `quote_not_found`
5. Quote appearing twice is dropped with reason `quote_ambiguous`
6. Two candidates, same field, same value → single `proposed`
7. Two candidates, same field, different values → `conflicting` with both spans
8. Empty candidate array → every field `insufficient_evidence`
9. Span offsets returned are correct for a quote containing a Finnish character (ä, ö)

Test 9 is not padding. Offset arithmetic on non-ASCII is where this kind of code actually breaks,
and a Finnish company will care.

---

## 6. Prompt design

Keep the prompt in `lib/prompt.ts` with an exported `PROMPT_VERSION`. Store that version on every
draft row. Being able to say "every stored output is traceable to a prompt version and a model
version" is a production-engineering answer, not a hobby-project answer.

### Rules for the prompt

- State the full field schema and allowed values inline.
- Instruct: return only candidates supported by words actually present in the note.
- Instruct: `quote` must be copied character-for-character from the note.
- Instruct: if a field is not addressed by the note, return no candidate for it. Do not guess.
- Instruct: if the note contains contradictory statements about a field, return a candidate for
  each, and do not attempt to resolve them.
- `temperature: 0`.
- Respond with JSON only, no prose, no markdown fences. Strip fences defensively anyway.

### Prompt don'ts

- Do not ask for a "confidence score." It is a number the model invents and you cannot audit it.
  Verification status is your confidence signal and it is derived from evidence, not from vibes.
- Do not put the field schema in the user message. It belongs in the system prompt.
- Do not let the prompt say anything about clinical significance, risk, or recommendations. The
  moment the output reads as clinical advice, the demo becomes a liability instead of an asset.

---

## 7. Visual design

### 7.1 The concept

Reject the default LLM-app layout, which is a chat panel on the left and a form on the right.
That layout says "I wrapped an API." It also buries the thing that matters, which is the link
between a word in the note and a field in the assessment.

**Concept: the note is the interface.**

The note sits full-width in a comfortable reading measure, set in a serif, like a document. The
drafted fields live in a rail to the right of it, and each rail card is vertically aligned to the
span it came from. Evidence is underlined in the note itself. Hovering a card lights its span.
Hovering a span lights its card.

This is a marked-up chart, which is what nurses have actually been doing on paper for a century.
It comes from the subject rather than from the framework.

### 7.2 Wireframe

```
┌──────────────────────────────────────────────────────────────────────────┐
│  ASSESSMENT DRAFT COPILOT                              [ Synthetic data ]│
│  Prototype · not an interRAI product · no real patient data              │
├───────────────────────────────────────────┬──────────────────────────────┤
│                                           │  DRAFT · 8 fields            │
│  Note 3 · fi · 21.8.2026 · night shift    │  ─────────────────────────── │
│                                           │                              │
│  Asiakas siirtyi vuoteesta pyörätuoliin   │ ┌──────────────────────────┐ │
│  ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾ ─┼─│ transfer_bed_chair       │ │
│  yhden hoitajan avustamana. Ruokahalu     │ │ assistance               │ │
│  ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾                 │ │ [ Accept ] [ Edit ] [ × ]│ │
│  on ollut selvästi heikompi kuin viime    │ └──────────────────────────┘ │
│  viikolla. Yöllä hieman levoton, mutta    │ ┌──────────────────────────┐ │
│  tiesi olevansa osastolla.                │ │ nutrition_intake_change  │ │
│                                           │ │ reduced                  │ │
│                                           │ └──────────────────────────┘ │
│                                           │ ┌──────────────────────────┐ │
│                                           │ │ falls_last_30_days       │ │
│                                           │ │ no evidence in this note │ │
│                                           │ └──────────────────────────┘ │
├───────────────────────────────────────────┴──────────────────────────────┤
│  4 dropped by verification    [ show ]        Confirm 6 fields →         │
└──────────────────────────────────────────────────────────────────────────┘
```

The bottom-left counter is the signature move. Leave it visible at all times. When Miikka opens
the link, "4 dropped by verification" is the first thing that will make him click.

### 7.3 Tokens

Color carries exactly one meaning in this interface: epistemic state. Nothing else is colored.

```css
--paper:     #F4F6F4;   /* pale eucalyptus, cool not cream */
--ink:       #17211D;   /* deep green-black, body text */
--rule:      #D3DBD4;   /* hairlines, card borders */
--evidence:  #2F6F5E;   /* pine — verified, proposed */
--uncertain: #B4762A;   /* ochre — insufficient evidence */
--conflict:  #8C3A3A;   /* dried red — conflicting */
--muted:     #6B7A72;   /* metadata, timestamps, field keys */
```

No gradients. No shadows except a 1px hairline. No border-radius above 4px.

### 7.4 Type

Three faces, and each one encodes who is speaking.

- **Bricolage Grotesque** — interface chrome, headings, buttons. The system's voice.
- **Source Serif 4** — the note body, 18px, line-height 1.65, measure 62ch. The human's voice.
- **IBM Plex Mono** — field keys, enum values, offsets, timestamps, reject reasons. The machine's
  voice.

Field keys stay in `snake_case` in mono. Do not prettify them into "Transfer bed to chair." The
raw key is more honest and it reads as engineering rather than as marketing.

### 7.5 Motion

One orchestrated moment, and nothing else.

When a draft returns, the evidence underlines draw left to right in document order, 90ms apart,
and each rail card fades in as its underline completes. Total sequence under 900ms.

Everything else is instant. Hover highlight is a 120ms background transition. No page transitions,
no scroll reveals, no skeleton shimmer.

Wrap the sequence in `@media (prefers-reduced-motion: reduce)` and render the final state directly.

### 7.6 Copy rules

- Sentence case everywhere. No title case, no all-caps except the single top-left wordmark.
- The empty state for a field reads `no evidence in this note`. Not "N/A", not "Unknown",
  not "The AI could not determine this."
- Errors state what happened and what to do. `Model returned invalid JSON. Try generating again.`
- Buttons say what happens: `Accept`, `Edit`, `Reject`, `Confirm 6 fields`. Never `Submit`.
- The banner never says "AI-powered." It says what the tool does.

---

## 8. Do's and don'ts

### Data and privacy

- **Do** seed all notes yourself and mark them `is_synthetic = true`.
- **Do** put a persistent banner: synthetic data only, do not paste real patient information.
- **Do** rate-limit the generate endpoint. A public URL with your API key behind it will get hit.
- **Do** pin the database and functions to an EU region.
- **Don't** send note text to any analytics, error tracker, or logging service. Log IDs only.
- **Don't** write a note-import feature. Paste plus seeded notes is enough, and an import feature
  invites someone to paste something real.
- **Don't** put the API key anywhere a client bundle can reach it. Server Route Handlers only,
  and no `NEXT_PUBLIC_` prefix on anything secret.

### Model handling

- **Do** validate the model response with Zod before it touches your logic.
- **Do** store the raw model response alongside the parsed result. When something looks wrong in
  the demo you want to be able to answer "why" in one query.
- **Do** handle the malformed-JSON case with a real error state. It will happen during the demo.
- **Don't** retry silently on a bad response. Retrying hides the failure rate, which is the number
  a CDO would actually want to know.
- **Don't** stream. Streaming adds an hour and buys nothing here, because the output is not read
  as it arrives.

### Code

- **Do** keep `lib/verify.ts` pure — input in, result out, no database, no network. That is what
  makes it testable in fifteen minutes.
- **Do** turn on TypeScript `strict` and fix the errors rather than casting to `any`.
- **Do** commit in small steps with real messages. The commit history is part of what gets read.
- **Don't** add a state management library. React state is enough for one page.
- **Don't** add authentication. It costs two hours and proves nothing. Say in the README that it
  is deliberately absent and what you would use instead.
- **Don't** generate a large test suite to inflate a number. Nine focused tests on the verification
  layer read better than two hundred generated ones, and your GitHub audit earlier this month is
  the reason to be careful here.

### README and claims

- **Do** state the build time honestly. One evening is the point, not a weakness.
- **Do** list what it does not do, in its own section.
- **Don't** claim any accuracy figure. You have six notes. There is no number to report.
- **Don't** use the words "leverage", "cutting-edge", "seamless", "passionate", or "revolutionize."
- **Don't** describe it as production-ready. Describe exactly what would be required to make it so.

### The call

- **Don't** open the call by talking about the demo. Let him ask, or mention it once near the end.
- **Don't** claim .NET experience. Say you built this in TypeScript because of the deploy target,
  and that you would want to be writing C# in the role.

---

## 9. Build schedule with cut lines

Assume you start at 19:00 and stop at 23:15. The cut lines matter more than the schedule.

| Time | Task | If you are behind at the end of this block |
|---|---|---|
| 19:00–19:30 | `create-next-app`, Tailwind, tokens, fonts, Neon project, Drizzle schema, push | Drop Drizzle, use a single JSON file for seeds and skip persistence entirely |
| 19:30–20:15 | `lib/schema.ts`, `lib/prompt.ts`, `lib/verify.ts` + 9 tests, all offline | Never cut this block. This is the project. |
| 20:15–20:45 | Route Handler `POST /api/drafts`, Anthropic call, persistence, error states | Skip persistence, return the draft in memory |
| 20:45–21:45 | The note-and-rail UI, span highlighting, hover linking | Drop the vertical alignment of cards to spans, keep the underlines |
| 21:45–22:10 | Accept / edit / reject, decisions table, dropped-candidates panel | Drop edit, keep accept and reject |
| 22:10–22:30 | Six seed notes | Never cut. Four notes minimum: normal, ambiguous, conflicting, Finnish. |
| 22:30–22:50 | Deploy, env vars, region, smoke test the live URL | — |
| 22:50–23:15 | README | Never cut. The README is what he will actually read. |
| 23:15 | Send the email. Stop. | If nothing is deployed by 23:15, send nothing and go to sleep. |

The motion sequence in 7.5 is the first thing to cut and the last thing to add. It is worth
twenty minutes if you have them and zero if you do not.

---

## 10. Seed notes

Six notes, all invented by you. Vary them deliberately.

1. **Straightforward, English.** Four or five fields clearly evidenced. This is the one that
   demonstrates the happy path.
2. **Finnish, night shift.** Mixed evidence. Include ä and ö inside a quoted span so the offset
   handling is visible.
3. **Ambiguous.** Hedged language throughout — "seemed a little unsteady", "possibly less
   appetite." Most fields should land on `insufficient_evidence`. This is the note that proves the
   system knows what it does not know.
4. **Self-contradicting.** Early in the note the client walks unaided; later the same note says a
   nurse assisted. Produces `conflicting` and shows both spans.
5. **Off-topic.** A note about a broken window and a visitor. Every field should come back empty.
   Zero hallucinated fields on this note is the strongest single thing in the demo.
6. **Long and rambling.** 400+ words with the relevant details buried. Shows the extraction is
   doing real work.

Order them in the UI so note 3 and note 5 are easy to find. If Miikka clicks anything, it will be
whichever one is labelled as the hard case.

---

## 11. Closing the .NET gap

Add a README section titled **Notes on the .NET equivalent**. Three short paragraphs, no more.

- The verification layer maps to a pure C# class with the same nine unit tests in xUnit. It has no
  dependencies and would be a straight port.
- The Route Handler maps to a Minimal API endpoint; the Zod schema maps to a record type plus
  `System.Text.Json` with `JsonSerializerOptions` set to reject unknown members, which gives you
  the same fail-closed behaviour.
- The reason this runs on Vercel rather than Azure App Service is the deploy target, not the
  architecture. Say that plainly.

This turns the stack mismatch from something he notices into something you addressed before he
noticed it.

---

## 12. Definition of done

- The live URL loads in under two seconds from a cold start.
- All six seed notes generate a draft without an unhandled error.
- Note 5 produces zero proposed fields.
- Note 4 produces at least one `conflicting` field with two visible spans.
- The dropped-candidates panel shows at least one real rejection with a reason.
- `npm test` passes, nine tests.
- The README has a "What this does not do" section and a "Notes on the .NET equivalent" section.
- The interRAI disclaimer is visible in the UI without scrolling.
- Keyboard focus is visible on every interactive element.
- Nothing in the repo contains an API key.

If all of these are true by 23:00, you have something worth sending. If eight of ten are true,
send it anyway. If four are true, do not send it, and go into the call rested instead.
