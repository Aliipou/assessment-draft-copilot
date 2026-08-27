using System;
using System.Collections.Generic;
using System.Text;

namespace AssessmentDraftCopilot.Verification;

/// <summary>
/// The two permitted transforms, and nothing else.
/// </summary>
/// <remarks>
/// NFC, and whitespace runs (including NBSP) collapsed to a single space. No fuzzy
/// matching, no stemming, no case folding, no punctuation stripping, no similarity
/// threshold. Every span this library returns is anchored to literal text, and that
/// is the whole claim of the project.
/// <para>
/// Every non-ASCII character in this file is written as a \uXXXX escape on purpose:
/// the source stays pure ASCII, so no compiler codepage and no editor round-trip can
/// quietly alter the character tables below.
/// </para>
/// </remarks>
public static class Normalization
{
    /// <summary>
    /// Whitespace that collapses to a single space. NBSP (U+00A0) is included
    /// deliberately: a note pasted out of a word processor is full of them, and a
    /// model quoting that note types an ordinary space.
    /// </summary>
    public static bool IsCollapsibleWhitespace(char c) =>
        c == ' '
        || c == '\t'
        || c == '\n'
        || c == '\r'
        || c == '\f'
        || c == '\v'
        || c == '\u00A0';

    /// <summary>
    /// Combining marks. Used only to keep a base character and its marks inside one
    /// segment, so NFC can compose them.
    /// </summary>
    /// <remarks>
    /// The explicit ranges are carried across verbatim from the COMBINING_MARK regex
    /// in lib/verify.ts (which spells them out because the TypeScript targets ES2017,
    /// where Unicode property escapes are unavailable). .NET could ask
    /// <c>CharUnicodeInfo.GetUnicodeCategory</c> instead, but then the two
    /// implementations would drift apart whenever either side changed its Unicode
    /// tables. Same table, same segmentation, same offsets.
    /// </remarks>
    public static bool IsCombiningMark(char c) => c switch
    {
        >= '\u0300' and <= '\u036F' => true,
        >= '\u0483' and <= '\u0489' => true,
        >= '\u0591' and <= '\u05BD' => true,
        '\u05BF' => true,
        '\u05C1' or '\u05C2' => true,
        '\u05C4' or '\u05C5' => true,
        '\u05C7' => true,
        >= '\u0610' and <= '\u061A' => true,
        >= '\u064B' and <= '\u065F' => true,
        '\u0670' => true,
        >= '\u06D6' and <= '\u06DC' => true,
        >= '\u06DF' and <= '\u06E4' => true,
        '\u06E7' or '\u06E8' => true,
        >= '\u06EA' and <= '\u06ED' => true,
        '\u0711' => true,
        >= '\u0730' and <= '\u074A' => true,
        >= '\u07A6' and <= '\u07B0' => true,
        >= '\u0816' and <= '\u0819' => true,
        >= '\u081B' and <= '\u0823' => true,
        >= '\u0825' and <= '\u0827' => true,
        >= '\u0829' and <= '\u082D' => true,
        >= '\u093A' and <= '\u094F' => true,
        >= '\u0951' and <= '\u0957' => true,
        '\u0962' or '\u0963' => true,
        '\u0E31' => true,
        >= '\u0E34' and <= '\u0E3A' => true,
        >= '\u0E47' and <= '\u0E4E' => true,
        >= '\u1AB0' and <= '\u1AFF' => true,
        >= '\u1DC0' and <= '\u1DFF' => true,
        >= '\u20D0' and <= '\u20F0' => true,
        >= '\uFE20' and <= '\uFE2F' => true,
        _ => false,
    };

    /// <summary>
    /// Code units consumed by the code point starting at <paramref name="i"/>
    /// (1, or 2 for a surrogate pair).
    /// </summary>
    /// <remarks>
    /// Every offset in this library is a UTF-16 code unit index, which is the same
    /// unit a JavaScript string index uses. That is neither a coincidence nor an
    /// implementation detail: it is what makes this port return the same numbers as
    /// lib/verify.ts for the same note, and what lets the browser client slice the
    /// note with them. Counting runes or grapheme clusters would be tidier C# and
    /// would disagree with the client.
    /// </remarks>
    public static int CodeUnitsAt(string s, int i)
    {
        if (char.IsHighSurrogate(s[i]) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1]))
        {
            return 2;
        }

        return 1;
    }

    /// <summary>
    /// NFC, tolerating text that .NET refuses to normalise.
    /// </summary>
    /// <remarks>
    /// <see cref="string.Normalize(NormalizationForm)"/> throws
    /// <see cref="ArgumentException"/> on an unpaired surrogate, where the JavaScript
    /// String.prototype.normalize leaves it alone. Model output and pasted note text
    /// are both untrusted, and verification has to stay total: it returns verdicts,
    /// it does not throw. Leaving the offending text unnormalised means it will
    /// simply fail to match, which is the right verdict for mojibake anyway.
    /// </remarks>
    public static string NormalizeFormC(string s)
    {
        try
        {
            return s.Normalize(NormalizationForm.FormC);
        }
        catch (ArgumentException)
        {
            return s;
        }
    }

    /// <summary>
    /// The two permitted transforms, applied to a quote: NFC, then whitespace runs
    /// (including NBSP) to a single space, then trim.
    /// </summary>
    public static string NormalizeQuote(string quote)
    {
        ArgumentNullException.ThrowIfNull(quote);

        string nfc = NormalizeFormC(quote);

        var builder = new StringBuilder(nfc.Length);
        int i = 0;
        while (i < nfc.Length)
        {
            if (IsCollapsibleWhitespace(nfc[i]))
            {
                builder.Append(' ');
                while (i < nfc.Length && IsCollapsibleWhitespace(nfc[i]))
                {
                    i++;
                }

                continue;
            }

            builder.Append(nfc[i]);
            i++;
        }

        return builder.ToString().Trim();
    }
}
