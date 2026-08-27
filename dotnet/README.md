# Verification layer, in C#

This is the verification core of Assessment Draft Copilot, ported to C#. Same behaviour, same
eleven tests, same offsets.

```bash
cd dotnet
dotnet test
```

## Why it exists

The root README claims that the verification layer is a pure function with no I/O and ports
directly to a C# class with the same tests in xUnit and no dependencies. That is an easy thing to
claim and a cheap thing to check, so it is checked here rather than asserted.

`AssessmentDraftCopilot.Verification` has zero package references. It needs nothing but the BCL,
because verification is a function over strings.

## What is the same

The same two normalisations, NFC and whitespace-run collapsing including NBSP, and nothing else.
The same index map from the normalised note back into the original string, so returned offsets
index the original note text and `noteBody[Start..End]` is the real renderable span. The same
verdicts in the same order: unknown field, value outside the enum, quote not found, quote
ambiguous. The same grouping into `Proposed`, `InsufficientEvidence` and `Conflicting`.

Offsets are UTF-16 code unit indices on both sides. That is what lets the two implementations
return the same numbers for the same note, and it is why this port counts code units rather than
runes or grapheme clusters, which would be tidier C# and would disagree with the client.

One thing worth naming: every comparison here passes `StringComparison.Ordinal` explicitly. The
.NET default for `string.IndexOf(string)` is culture-sensitive, and under it text this layer must
treat as different can compare equal — at which point "the model's quotation appears in the note"
stops meaning what it says.

## What is not ported

The HTTP layer and the model client. The equivalent ASP.NET Core shape would be a Minimal API
endpoint, with the Zod schema replaced by a record type deserialised by `System.Text.Json`
configured to reject unknown members, which gives the same fail-closed behaviour on unexpected
model output.
