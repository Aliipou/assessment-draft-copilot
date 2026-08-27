using System;
using System.Collections.Generic;
using System.Globalization;

namespace AssessmentDraftCopilot.Verification;

/*
 * The assessment schema in this prototype is INVENTED.
 * It contains no interRAI items, no interRAI response scales and no published
 * scoring algorithm. See README.
 *
 * Port of lib/schema.ts. The TypeScript is the specification; where C# would
 * idiomatically differ (an enum instead of a string union, records instead of
 * object literals) the C# is idiomatic. Where behaviour would differ, behaviour
 * wins.
 */

/// <summary>
/// The eight fields of the invented assessment schema.
/// </summary>
/// <remarks>
/// A real enum rather than a bare string, so that anything reaching this type has
/// already been validated. The wire form stays snake_case; see
/// <see cref="FieldKeys.ToWireName"/>.
/// </remarks>
public enum FieldKey
{
    MobilityIndoors,
    TransferBedChair,
    Dressing,
    Eating,
    OrientationTimePlace,
    MoodLowIndicators,
    NutritionIntakeChange,
    FallsLast30Days,
}

/// <summary>
/// The ordered field list, plus conversion between <see cref="FieldKey"/> and the
/// snake_case wire names used by the model and the JSON API.
/// </summary>
public static class FieldKeys
{
    /// <summary>
    /// Schema order. Every <see cref="VerifyResult"/> lists all eight fields in this
    /// order, always. Mirrors FIELD_KEYS in lib/schema.ts.
    /// </summary>
    public static readonly IReadOnlyList<FieldKey> All = new[]
    {
        FieldKey.MobilityIndoors,
        FieldKey.TransferBedChair,
        FieldKey.Dressing,
        FieldKey.Eating,
        FieldKey.OrientationTimePlace,
        FieldKey.MoodLowIndicators,
        FieldKey.NutritionIntakeChange,
        FieldKey.FallsLast30Days,
    };

    /// <summary>The snake_case name used on the wire.</summary>
    public static string ToWireName(this FieldKey key) => key switch
    {
        FieldKey.MobilityIndoors => "mobility_indoors",
        FieldKey.TransferBedChair => "transfer_bed_chair",
        FieldKey.Dressing => "dressing",
        FieldKey.Eating => "eating",
        FieldKey.OrientationTimePlace => "orientation_time_place",
        FieldKey.MoodLowIndicators => "mood_low_indicators",
        FieldKey.NutritionIntakeChange => "nutrition_intake_change",
        FieldKey.FallsLast30Days => "falls_last_30_days",
        _ => throw new ArgumentOutOfRangeException(nameof(key), key, "Unknown field key."),
    };

    /// <summary>
    /// The counterpart of isFieldKey() in lib/verify.ts: exact, ordinal membership.
    /// A C# switch on a string compares ordinally, which is what we want; the model
    /// sends "dressing", never "DRESSING", and we do not meet it half way.
    /// </summary>
    public static bool TryParse(string wireName, out FieldKey key)
    {
        switch (wireName)
        {
            case "mobility_indoors":
                key = FieldKey.MobilityIndoors;
                return true;
            case "transfer_bed_chair":
                key = FieldKey.TransferBedChair;
                return true;
            case "dressing":
                key = FieldKey.Dressing;
                return true;
            case "eating":
                key = FieldKey.Eating;
                return true;
            case "orientation_time_place":
                key = FieldKey.OrientationTimePlace;
                return true;
            case "mood_low_indicators":
                key = FieldKey.MoodLowIndicators;
                return true;
            case "nutrition_intake_change":
                key = FieldKey.NutritionIntakeChange;
                return true;
            case "falls_last_30_days":
                key = FieldKey.FallsLast30Days;
                return true;
            default:
                key = default;
                return false;
        }
    }
}

/// <summary>What a field will accept.</summary>
public abstract record FieldDef(FieldKey Key)
{
    /// <summary>Allowed values as strings, for use in selects.</summary>
    public abstract IReadOnlyList<string> AllowedValues { get; }

    /// <summary>
    /// Exact membership only. Never coerce, never fuzzy-match, never take the nearest
    /// option: "a few" is a rejection, not a 3.
    /// </summary>
    public abstract bool IsAllowed(string value);
}

/// <summary>A field with a closed set of string values.</summary>
public sealed record EnumFieldDef(FieldKey Key, IReadOnlyList<string> Values) : FieldDef(Key)
{
    public override IReadOnlyList<string> AllowedValues => Values;

    public override bool IsAllowed(string value)
    {
        for (int i = 0; i < Values.Count; i++)
        {
            if (string.Equals(Values[i], value, StringComparison.Ordinal))
            {
                return true;
            }
        }

        return false;
    }
}

/// <summary>A field holding an integer in an inclusive range, carried as a string.</summary>
public sealed record IntegerFieldDef(FieldKey Key, int Min, int Max) : FieldDef(Key)
{
    public override IReadOnlyList<string> AllowedValues
    {
        get
        {
            var values = new List<string>(Max - Min + 1);
            for (int i = Min; i <= Max; i++)
            {
                values.Add(i.ToString(CultureInfo.InvariantCulture));
            }

            return values;
        }
    }

    public override bool IsAllowed(string value)
    {
        // The TypeScript uses /^\d+$/, and the JavaScript \d is ASCII 0-9 only.
        // The .NET \d matches every Unicode decimal digit, so U+0662 (the
        // Arabic-Indic digit two) would sneak through a naive regex port.
        // Hand-rolled ASCII check instead: no regex, and no chance of the two
        // implementations disagreeing.
        if (value.Length == 0)
        {
            return false;
        }

        foreach (char c in value)
        {
            if (c < '0' || c > '9')
            {
                return false;
            }
        }

        // long, not int: a twelve-digit run of ASCII digits must come back "out of
        // range", not OverflowException. Anything too long even for a long fails
        // TryParse and is likewise rejected, which is the same verdict.
        if (!long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out long n))
        {
            return false;
        }

        return n >= Min && n <= Max;
    }
}

/// <summary>The field definitions. Mirrors FIELDS in lib/schema.ts.</summary>
public static class Schema
{
    private static readonly IReadOnlyList<string> Adl = new[]
    {
        "independent",
        "supervision",
        "assistance",
        "dependent",
    };

    private static readonly IReadOnlyDictionary<FieldKey, FieldDef> Definitions =
        new Dictionary<FieldKey, FieldDef>
        {
            [FieldKey.MobilityIndoors] = new EnumFieldDef(FieldKey.MobilityIndoors, Adl),
            [FieldKey.TransferBedChair] = new EnumFieldDef(FieldKey.TransferBedChair, Adl),
            [FieldKey.Dressing] = new EnumFieldDef(FieldKey.Dressing, Adl),
            [FieldKey.Eating] = new EnumFieldDef(FieldKey.Eating, Adl),
            [FieldKey.OrientationTimePlace] = new EnumFieldDef(
                FieldKey.OrientationTimePlace,
                new[] { "oriented", "intermittent", "disoriented" }),
            [FieldKey.MoodLowIndicators] = new EnumFieldDef(
                FieldKey.MoodLowIndicators,
                new[] { "none", "occasional", "frequent" }),
            [FieldKey.NutritionIntakeChange] = new EnumFieldDef(
                FieldKey.NutritionIntakeChange,
                new[] { "stable", "reduced", "markedly_reduced" }),
            [FieldKey.FallsLast30Days] = new IntegerFieldDef(FieldKey.FallsLast30Days, 0, 30),
        };

    /// <summary>The definition of a field.</summary>
    public static FieldDef Definition(FieldKey key) => Definitions[key];

    /// <summary>Allowed values for a field, as strings, for use in selects.</summary>
    public static IReadOnlyList<string> AllowedValues(FieldKey key) => Definitions[key].AllowedValues;

    /// <summary>Whether a value is a member of that field enum / integer range.</summary>
    public static bool IsAllowedValue(FieldKey key, string value) => Definitions[key].IsAllowed(value);
}
