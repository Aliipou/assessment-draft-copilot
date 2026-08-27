using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using AssessmentDraftCopilot.Verification;
using Xunit;

namespace AssessmentDraftCopilot.Verification.Tests;

/// <summary>
/// The same eleven tests as <c>lib/verify.test.ts</c>, in the same order, against
/// the same fixtures. If one of these ever disagrees with its TypeScript twin, the
/// two implementations have drifted and one of them is wrong.
/// </summary>
public sealed class VerifierTests
{
    private const string NoteMobility =
        "Patient walks indoors with a rollator and needs supervision on stairs.";

    private const string NoteDressing =
        "Dressing requires assistance with the upper body. Staff assist with buttons and zips daily.";

    private static FieldResult Field(VerifyResult result, FieldKey key) =>
        result.Fields.Single(f => f.FieldKey == key);

    private static Candidate C(string fieldKey, string quote, string value) =>
        new(fieldKey, value, quote);

    [Fact]
    public void Test01_AcceptsAValidCandidateAndReturnsACorrectSpan()
    {
        const string quote = "walks indoors with a rollator";

        VerifyResult result = Verifier.Verify(
            NoteMobility,
            new[] { C("mobility_indoors", quote, "supervision") });

        FieldResult f = Field(result, FieldKey.MobilityIndoors);
        Assert.Equal(FieldState.Proposed, f.State);
        Assert.Equal("supervision", f.Value);
        VerifiedSpan span = Assert.Single(f.Spans);
        Assert.Equal(NoteMobility.IndexOf(quote, StringComparison.Ordinal), span.Start);
        Assert.Equal(NoteMobility.IndexOf(quote, StringComparison.Ordinal) + quote.Length, span.End);
        Assert.Equal(quote, NoteMobility[span.Start..span.End]);
        Assert.Equal(quote, span.Text);
        Assert.Equal("supervision", span.Value);
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test02_DropsAnUnknownFieldKey()
    {
        VerifyResult result = Verifier.Verify(
            NoteMobility,
            new[] { C("blood_pressure", "walks indoors with a rollator", "supervision") });

        Rejection rejection = Assert.Single(result.Rejected);
        Assert.Equal("blood_pressure", rejection.FieldKey);
        Assert.Equal("walks indoors with a rollator", rejection.Quote);
        Assert.Equal("supervision", rejection.Value);
        Assert.Equal(RejectReason.UnknownField, rejection.Reason);
        Assert.All(result.Fields, f => Assert.Equal(FieldState.InsufficientEvidence, f.State));
    }

    [Fact]
    public void Test03_DropsAValueOutsideTheEnum()
    {
        VerifyResult result = Verifier.Verify(
            NoteMobility,
            new[] { C("mobility_indoors", "walks indoors with a rollator", "mostly independent") });

        Rejection rejection = Assert.Single(result.Rejected);
        Assert.Equal(RejectReason.ValueNotInEnum, rejection.Reason);
        Assert.Equal("mostly independent", rejection.Value);

        FieldResult f = Field(result, FieldKey.MobilityIndoors);
        Assert.Equal(FieldState.InsufficientEvidence, f.State);
        Assert.Null(f.Value);
        Assert.Empty(f.Spans);
    }

    [Fact]
    public void Test04_DropsAQuoteThatIsNotInTheNote()
    {
        VerifyResult result = Verifier.Verify(
            NoteMobility,
            new[] { C("mobility_indoors", "uses a wheelchair outdoors", "dependent") });

        Rejection rejection = Assert.Single(result.Rejected);
        Assert.Equal(RejectReason.QuoteNotFound, rejection.Reason);
        Assert.Equal(FieldState.InsufficientEvidence, Field(result, FieldKey.MobilityIndoors).State);
    }

    [Fact]
    public void Test05_DropsAQuoteThatAppearsTwice()
    {
        const string note = "Needs help in the morning. Needs help in the evening as well.";

        VerifyResult result = Verifier.Verify(
            note,
            new[] { C("dressing", "Needs help", "assistance") });

        Rejection rejection = Assert.Single(result.Rejected);
        Assert.Equal(RejectReason.QuoteAmbiguous, rejection.Reason);
        Assert.Equal(FieldState.InsufficientEvidence, Field(result, FieldKey.Dressing).State);
    }

    [Fact]
    public void Test06_TwoCandidatesSameFieldSameValueGiveOneProposedSpan()
    {
        const string first = "requires assistance with the upper body";
        const string second = "Staff assist with buttons and zips";

        VerifyResult result = Verifier.Verify(
            NoteDressing,
            new[]
            {
                C("dressing", second, "assistance"),
                C("dressing", first, "assistance"),
            });

        FieldResult f = Field(result, FieldKey.Dressing);
        Assert.Equal(FieldState.Proposed, f.State);
        Assert.Equal("assistance", f.Value);
        VerifiedSpan span = Assert.Single(f.Spans);

        // The first span by start offset is kept, whatever order the model sent them in.
        Assert.Equal(NoteDressing.IndexOf(first, StringComparison.Ordinal), span.Start);
        Assert.Equal(first, span.Text);
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test07_TwoCandidatesSameFieldDifferentValuesConflict()
    {
        const string first = "requires assistance with the upper body";
        const string second = "Staff assist with buttons and zips";

        VerifyResult result = Verifier.Verify(
            NoteDressing,
            new[]
            {
                C("dressing", second, "dependent"),
                C("dressing", first, "assistance"),
            });

        FieldResult f = Field(result, FieldKey.Dressing);
        Assert.Equal(FieldState.Conflicting, f.State);
        Assert.Null(f.Value);
        Assert.Equal(2, f.Spans.Count);
        Assert.True(f.Spans[0].Start < f.Spans[1].Start);
        Assert.Equal(first, f.Spans[0].Text);
        Assert.Equal("assistance", f.Spans[0].Value);
        Assert.Equal(second, f.Spans[1].Text);
        Assert.Equal("dependent", f.Spans[1].Value);
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test08_AnEmptyCandidateListLeavesAllEightFieldsInsufficient()
    {
        VerifyResult result = Verifier.Verify(NoteMobility, Array.Empty<Candidate>());

        Assert.Equal(8, result.Fields.Count);
        Assert.Equal(FieldKeys.All, result.Fields.Select(f => f.FieldKey).ToArray());
        Assert.All(result.Fields, f =>
        {
            Assert.Equal(FieldState.InsufficientEvidence, f.State);
            Assert.Null(f.Value);
            Assert.Empty(f.Spans);
        });
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test09_MatchesAFinnishNfdQuoteAgainstAnNfcNote()
    {
        string note = "Asiakas syö itsenäisesti ja liikkuu sisätiloissa."
            .Normalize(NormalizationForm.FormC);
        string expected = "syö itsenäisesti".Normalize(NormalizationForm.FormC);
        string modelQuote = expected.Normalize(NormalizationForm.FormD);

        // Sanity: the two forms are genuinely different strings.
        Assert.NotEqual(expected, modelQuote);
        Assert.True(modelQuote.Length > expected.Length);
        Assert.DoesNotContain(modelQuote, note, StringComparison.Ordinal);

        VerifyResult result = Verifier.Verify(
            note,
            new[] { C("eating", modelQuote, "independent") });

        FieldResult f = Field(result, FieldKey.Eating);
        Assert.Equal(FieldState.Proposed, f.State);
        Assert.Equal("independent", f.Value);
        VerifiedSpan span = Assert.Single(f.Spans);

        // Assert on the slice, not just on the numbers.
        Assert.Equal(expected, note[span.Start..span.End]);
        Assert.Equal(expected, span.Text);
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test10_MatchesAcrossALineBreakAndDoubleSpaces()
    {
        const string note = "Patient needs\n  assistance  with dressing every morning.";
        const string modelQuote = "needs assistance with dressing";
        const string expected = "needs\n  assistance  with dressing";

        VerifyResult result = Verifier.Verify(
            note,
            new[] { C("dressing", modelQuote, "assistance") });

        FieldResult f = Field(result, FieldKey.Dressing);
        Assert.Equal(FieldState.Proposed, f.State);
        VerifiedSpan span = Assert.Single(f.Spans);
        Assert.Equal(expected, note[span.Start..span.End]);
        Assert.Equal(expected, span.Text);

        // The span stops after the last matched character, not after trailing space.
        Assert.Equal(' ', note[span.End]);
        Assert.Empty(result.Rejected);
    }

    [Fact]
    public void Test11_FallsAcceptsTwoAndRejectsAFewAndThirtyOne()
    {
        const string note = "Two falls in the past month, both in the bathroom at night.";
        const string quote = "Two falls in the past month";

        VerifyResult result = Verifier.Verify(
            note,
            new[]
            {
                C("falls_last_30_days", quote, "2"),
                C("falls_last_30_days", quote, "a few"),
                C("falls_last_30_days", quote, "31"),
            });

        FieldResult f = Field(result, FieldKey.FallsLast30Days);
        Assert.Equal(FieldState.Proposed, f.State);
        Assert.Equal("2", f.Value);
        VerifiedSpan span = Assert.Single(f.Spans);
        Assert.Equal(quote, note[span.Start..span.End]);

        Assert.Equal(2, result.Rejected.Count);
        Assert.All(result.Rejected, r =>
        {
            Assert.Equal("falls_last_30_days", r.FieldKey);
            Assert.Equal(quote, r.Quote);
            Assert.Equal(RejectReason.ValueNotInEnum, r.Reason);
        });
        Assert.Equal(new[] { "a few", "31" }, result.Rejected.Select(r => r.Value).ToArray());
    }
}
