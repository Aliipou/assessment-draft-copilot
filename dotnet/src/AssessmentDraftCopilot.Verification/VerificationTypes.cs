using System.Collections.Generic;

namespace AssessmentDraftCopilot.Verification;

/* -------------------------------------------------------------------------- */
/* What the model is allowed to return                                        */
/* -------------------------------------------------------------------------- */

/// <summary>
/// One claim from the model, before verification.
/// </summary>
/// <remarks>
/// Note what is missing: no confidence score, no free-text summary and no
/// character offsets. Offsets are located server-side; a model asked for them
/// returns numbers that look right and are wrong.
/// <para>
/// <see cref="FieldKey"/> is a plain <see cref="string"/>, not the
/// <see cref="AssessmentDraftCopilot.Verification.FieldKey"/> enum, precisely so
/// that an unknown key survives as far as verification and can be recorded as a
/// rejection the reviewer sees, rather than being thrown away at the parse
/// boundary.
/// </para>
/// </remarks>
public sealed record Candidate(string FieldKey, string Value, string Quote);

/* -------------------------------------------------------------------------- */
/* What verification produces                                                 */
/* -------------------------------------------------------------------------- */

/// <summary>
/// A located quote. Offsets index into the ORIGINAL note body, not a normalised
/// copy, so <c>noteBody[Start..End]</c> is the real renderable text.
/// </summary>
public sealed record VerifiedSpan(int Start, int End, string Text, string Value);

/// <summary>The state of one field after verification.</summary>
public enum FieldState
{
    /// <summary>Supported by evidence in the note. Still a proposal for a human.</summary>
    Proposed,

    /// <summary>No surviving span. The machine declines to guess.</summary>
    InsufficientEvidence,

    /// <summary>Two or more spans support different values. Surfaced, never resolved.</summary>
    Conflicting,
}

/// <summary>One field of the assessment after verification.</summary>
/// <param name="Value"><see langword="null"/> unless <paramref name="State"/> is
/// <see cref="FieldState.Proposed"/>.</param>
public sealed record FieldResult(
    FieldKey FieldKey,
    FieldState State,
    string? Value,
    IReadOnlyList<VerifiedSpan> Spans);

/// <summary>Why a candidate was refused.</summary>
public enum RejectReason
{
    /// <summary>The model named a field that is not in the schema.</summary>
    UnknownField,

    /// <summary>The value is not a member of that field enum or integer range.</summary>
    ValueNotInEnum,

    /// <summary>The quote is not literally present in the note.</summary>
    QuoteNotFound,

    /// <summary>The quote occurs more than once, so it anchors nothing.</summary>
    QuoteAmbiguous,
}

/// <summary>A refused candidate.</summary>
/// <param name="FieldKey">Kept exactly as the model sent it, even when it is not a
/// known field.</param>
public sealed record Rejection(string FieldKey, string Quote, string Value, RejectReason Reason);

/// <summary>Whether verification accepted or refused a candidate.</summary>
public enum Verdict
{
    /// <summary>The quote was located and the value was allowed.</summary>
    Accepted,

    /// <summary>The candidate failed one of the checks.</summary>
    Rejected,
}

/// <summary>
/// One row per candidate the model produced, with the verdict verification reached.
/// </summary>
/// <remarks>
/// The rejection list alone is empty whenever the model behaves, which hides the
/// fact that every candidate was checked. The ledger shows the check running on all
/// of them, so "0 dropped" reads as a result rather than as an absence.
/// </remarks>
/// <param name="FieldKey">As the model sent it — may not be a known field key.</param>
/// <param name="Reason"><see langword="null"/> when accepted.</param>
/// <param name="Span"><see langword="null"/> when rejected.</param>
public sealed record LedgerEntry(
    string FieldKey,
    string Value,
    string Quote,
    Verdict Verdict,
    RejectReason? Reason,
    VerifiedSpan? Span);

/// <summary>The output of <see cref="Verifier.Verify"/>.</summary>
/// <param name="Fields">Always all eight fields, in <see cref="FieldKeys.All"/> order.</param>
/// <param name="Rejected">Never silently dropped. Showing these is half the demo.</param>
/// <param name="Ledger">Every candidate, accepted or rejected, in the order the model returned them.</param>
public sealed record VerifyResult(
    IReadOnlyList<FieldResult> Fields,
    IReadOnlyList<Rejection> Rejected,
    IReadOnlyList<LedgerEntry> Ledger);
