using System;
using System.Collections.Generic;
using System.Text;

namespace AssessmentDraftCopilot.Verification;

/// <summary>
/// A normalised copy of the note, plus — per normalised character — the half-open
/// range of ORIGINAL indices it came from.
/// </summary>
/// <remarks>
/// Matching happens on <see cref="Text"/>; offsets are never reported from it.
/// Everything handed back to a caller is an offset into the original note body.
/// </remarks>
public sealed class NoteIndex
{
    internal NoteIndex(string text, int[] starts, int[] ends)
    {
        Text = text;
        Starts = starts;
        Ends = ends;
    }

    /// <summary>The normalised note.</summary>
    public string Text { get; }

    /// <summary>Original index at which normalised character i begins.</summary>
    public IReadOnlyList<int> Starts { get; }

    /// <summary>Original index just past the last original char behind normalised character i.</summary>
    public IReadOnlyList<int> Ends { get; }

    internal int[] StartsArray => (int[])Starts;

    internal int[] EndsArray => (int[])Ends;
}

/// <summary>The outcome of locating a quote in a note.</summary>
public readonly record struct QuoteMatch(bool Ok, int Start, int End, RejectReason Reason)
{
    internal static QuoteMatch Found(int start, int end) => new(true, start, end, default);

    internal static QuoteMatch Failed(RejectReason reason) => new(false, 0, 0, reason);
}

/// <summary>
/// Server-side verification of model candidates.
/// </summary>
/// <remarks>
/// The model is never trusted to state a value. It returns a field, a value and a
/// quotation; this class locates the quotation in the note itself, and only text
/// that is literally present in the note can support a value.
/// <para>
/// Pure: no I/O, no clock, no static mutable state. A straight port of
/// <c>lib/verify.ts</c>, and the eleven tests are the same eleven tests.
/// </para>
/// </remarks>
public static class Verifier
{
    /// <summary>
    /// Build the normalised note and the map back into the original string in one walk.
    /// </summary>
    /// <remarks>
    /// Two kinds of step:
    /// <list type="bullet">
    /// <item>a whitespace run of any length emits ONE space, mapped back to the first
    /// character of the run and ending one character in, so a span can never absorb
    /// trailing whitespace;</item>
    /// <item>otherwise a base code point plus any following combining marks form one
    /// segment, NFC-normalised as a unit. NFC can change length, so every normalised
    /// character the segment produced maps back to the whole original segment.</item>
    /// </list>
    /// </remarks>
    public static NoteIndex BuildNoteIndex(string noteBody)
    {
        ArgumentNullException.ThrowIfNull(noteBody);

        var starts = new List<int>(noteBody.Length);
        var ends = new List<int>(noteBody.Length);
        var text = new StringBuilder(noteBody.Length);

        int n = noteBody.Length;
        int i = 0;

        while (i < n)
        {
            if (Normalization.IsCollapsibleWhitespace(noteBody[i]))
            {
                int j = i;
                while (j < n && Normalization.IsCollapsibleWhitespace(noteBody[j]))
                {
                    j++;
                }

                text.Append(' ');
                starts.Add(i);
                ends.Add(i + 1);
                i = j;
                continue;
            }

            int k = i + Normalization.CodeUnitsAt(noteBody, i);
            while (k < n)
            {
                int w = Normalization.CodeUnitsAt(noteBody, k);
                if (w != 1 || !Normalization.IsCombiningMark(noteBody[k]))
                {
                    break;
                }

                k += w;
            }

            string segment = Normalization.NormalizeFormC(noteBody[i..k]);
            for (int s = 0; s < segment.Length; s++)
            {
                starts.Add(i);
                ends.Add(k);
            }

            text.Append(segment);
            i = k;
        }

        return new NoteIndex(text.ToString(), starts.ToArray(), ends.ToArray());
    }

    /// <summary>
    /// Locate a quote in the note. First occurrence via IndexOf; a second occurrence
    /// makes it ambiguous.
    /// </summary>
    /// <remarks>
    /// <see cref="StringComparison.Ordinal"/> everywhere, deliberately. The .NET
    /// default for <c>string.IndexOf(string)</c> is culture-sensitive, which would
    /// silently equate text this layer must treat as different — and "the model's
    /// quotation appears in the note" would stop meaning what it says.
    /// </remarks>
    public static QuoteMatch LocateQuote(string noteBody, NoteIndex index, string quote)
    {
        ArgumentNullException.ThrowIfNull(noteBody);
        ArgumentNullException.ThrowIfNull(index);
        ArgumentNullException.ThrowIfNull(quote);

        string q = Normalization.NormalizeQuote(quote);
        if (q.Length == 0)
        {
            return QuoteMatch.Failed(RejectReason.QuoteNotFound);
        }

        int first = index.Text.IndexOf(q, StringComparison.Ordinal);
        if (first < 0)
        {
            return QuoteMatch.Failed(RejectReason.QuoteNotFound);
        }

        if (first + 1 <= index.Text.Length
            && index.Text.IndexOf(q, first + 1, StringComparison.Ordinal) >= 0)
        {
            return QuoteMatch.Failed(RejectReason.QuoteAmbiguous);
        }

        int start = index.StartsArray[first];
        int end = index.EndsArray[first + q.Length - 1];

        // Redundant assertion, kept on purpose: the original slice about to be handed
        // to a UI must still be the quote that was matched, under the same two
        // transforms. If map and match ever disagree, refuse the span rather than
        // underline the wrong text.
        if (!string.Equals(Normalization.NormalizeQuote(noteBody[start..end]), q, StringComparison.Ordinal))
        {
            return QuoteMatch.Failed(RejectReason.QuoteNotFound);
        }

        return QuoteMatch.Found(start, end);
    }

    /// <summary>
    /// Verify a set of model candidates against the note they claim to come from.
    /// </summary>
    public static VerifyResult Verify(string noteBody, IReadOnlyList<Candidate> candidates)
    {
        ArgumentNullException.ThrowIfNull(noteBody);
        ArgumentNullException.ThrowIfNull(candidates);

        NoteIndex index = BuildNoteIndex(noteBody);
        var rejected = new List<Rejection>();
        var ledger = new List<LedgerEntry>();
        var survivors = new Dictionary<FieldKey, List<VerifiedSpan>>();

        void Reject(string fieldKey, string quote, string value, RejectReason reason)
        {
            rejected.Add(new Rejection(fieldKey, quote, value, reason));
            ledger.Add(new LedgerEntry(fieldKey, value, quote, Verdict.Rejected, reason, null));
        }

        foreach (Candidate candidate in candidates)
        {
            string fieldKey = candidate.FieldKey;
            string quote = candidate.Quote;
            string value = candidate.Value;

            // 1. field_key must be a known field
            if (!FieldKeys.TryParse(fieldKey, out FieldKey key))
            {
                Reject(fieldKey, quote, value, RejectReason.UnknownField);
                continue;
            }

            // 2. value must be a member of that field's enum / integer range
            if (!Schema.IsAllowedValue(key, value))
            {
                Reject(fieldKey, quote, value, RejectReason.ValueNotInEnum);
                continue;
            }

            // 3, 4, 5. locate, ambiguity check, redundant slice assertion
            QuoteMatch match = LocateQuote(noteBody, index, quote);
            if (!match.Ok)
            {
                Reject(fieldKey, quote, value, match.Reason);
                continue;
            }

            var span = new VerifiedSpan(
                match.Start,
                match.End,
                noteBody[match.Start..match.End],
                value);

            ledger.Add(new LedgerEntry(fieldKey, value, quote, Verdict.Accepted, null, span));

            if (survivors.TryGetValue(key, out List<VerifiedSpan>? bucket))
            {
                bucket.Add(span);
            }
            else
            {
                survivors[key] = new List<VerifiedSpan> { span };
            }
        }

        var fields = new List<FieldResult>(FieldKeys.All.Count);
        foreach (FieldKey key in FieldKeys.All)
        {
            List<VerifiedSpan> spans = survivors.TryGetValue(key, out List<VerifiedSpan>? found)
                ? new List<VerifiedSpan>(found)
                : new List<VerifiedSpan>();

            spans.Sort((a, b) => a.Start.CompareTo(b.Start));

            if (spans.Count == 0)
            {
                fields.Add(new FieldResult(
                    key,
                    FieldState.InsufficientEvidence,
                    null,
                    Array.Empty<VerifiedSpan>()));
                continue;
            }

            VerifiedSpan firstSpan = spans[0];
            bool sameValue = true;
            foreach (VerifiedSpan span in spans)
            {
                if (!string.Equals(span.Value, firstSpan.Value, StringComparison.Ordinal))
                {
                    sameValue = false;
                    break;
                }
            }

            if (sameValue)
            {
                // One survivor, or several that agree: keep the first span by start offset.
                fields.Add(new FieldResult(
                    key,
                    FieldState.Proposed,
                    firstSpan.Value,
                    new[] { firstSpan }));
                continue;
            }

            // Disagreement is surfaced, never resolved by the machine.
            fields.Add(new FieldResult(key, FieldState.Conflicting, null, spans));
        }

        return new VerifyResult(fields, rejected, ledger);
    }
}
