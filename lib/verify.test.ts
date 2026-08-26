import { describe, expect, it } from "vitest";
import { FIELD_KEYS, type FieldKey, type VerifyResult } from "./schema";
import { verify } from "./verify";

function field(result: VerifyResult, key: FieldKey) {
  const found = result.fields.find((f) => f.field_key === key);
  if (!found) throw new Error(`field ${key} missing from result`);
  return found;
}

const NOTE_MOBILITY =
  "Patient walks indoors with a rollator and needs supervision on stairs.";

const NOTE_DRESSING =
  "Dressing requires assistance with the upper body. Staff assist with buttons and zips daily.";

describe("verify", () => {
  it("1. accepts a valid candidate and returns a correct span", () => {
    const quote = "walks indoors with a rollator";
    const result = verify(NOTE_MOBILITY, [
      { field_key: "mobility_indoors", quote, value: "supervision" },
    ]);

    const f = field(result, "mobility_indoors");
    expect(f.state).toBe("proposed");
    expect(f.value).toBe("supervision");
    expect(f.spans).toHaveLength(1);
    expect(f.spans[0].start).toBe(NOTE_MOBILITY.indexOf(quote));
    expect(f.spans[0].end).toBe(NOTE_MOBILITY.indexOf(quote) + quote.length);
    expect(NOTE_MOBILITY.slice(f.spans[0].start, f.spans[0].end)).toBe(quote);
    expect(f.spans[0].text).toBe(quote);
    expect(f.spans[0].value).toBe("supervision");
    expect(result.rejected).toEqual([]);
  });

  it("2. drops an unknown field_key with reason unknown_field", () => {
    const result = verify(NOTE_MOBILITY, [
      {
        field_key: "blood_pressure",
        quote: "walks indoors with a rollator",
        value: "supervision",
      },
    ]);

    expect(result.rejected).toEqual([
      {
        field_key: "blood_pressure",
        quote: "walks indoors with a rollator",
        value: "supervision",
        reason: "unknown_field",
      },
    ]);
    expect(result.fields.every((f) => f.state === "insufficient_evidence")).toBe(
      true,
    );
  });

  it("3. drops a value outside the enum and leaves the field insufficient_evidence", () => {
    const result = verify(NOTE_MOBILITY, [
      {
        field_key: "mobility_indoors",
        quote: "walks indoors with a rollator",
        value: "mostly independent",
      },
    ]);

    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toBe("value_not_in_enum");
    expect(result.rejected[0].value).toBe("mostly independent");

    const f = field(result, "mobility_indoors");
    expect(f.state).toBe("insufficient_evidence");
    expect(f.value).toBeNull();
    expect(f.spans).toEqual([]);
  });

  it("4. drops a quote that is not in the note with reason quote_not_found", () => {
    const result = verify(NOTE_MOBILITY, [
      {
        field_key: "mobility_indoors",
        quote: "uses a wheelchair outdoors",
        value: "dependent",
      },
    ]);

    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toBe("quote_not_found");
    expect(field(result, "mobility_indoors").state).toBe(
      "insufficient_evidence",
    );
  });

  it("5. drops a quote that appears twice with reason quote_ambiguous", () => {
    const note =
      "Needs help in the morning. Needs help in the evening as well.";
    const result = verify(note, [
      { field_key: "dressing", quote: "Needs help", value: "assistance" },
    ]);

    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toBe("quote_ambiguous");
    expect(field(result, "dressing").state).toBe("insufficient_evidence");
  });

  it("6. two candidates, same field, same value -> one proposed field with one span", () => {
    const first = "requires assistance with the upper body";
    const second = "Staff assist with buttons and zips";
    const result = verify(NOTE_DRESSING, [
      { field_key: "dressing", quote: second, value: "assistance" },
      { field_key: "dressing", quote: first, value: "assistance" },
    ]);

    const f = field(result, "dressing");
    expect(f.state).toBe("proposed");
    expect(f.value).toBe("assistance");
    expect(f.spans).toHaveLength(1);
    // The first span by start offset is kept, whatever order the model sent them in.
    expect(f.spans[0].start).toBe(NOTE_DRESSING.indexOf(first));
    expect(f.spans[0].text).toBe(first);
    expect(result.rejected).toEqual([]);
  });

  it("7. two candidates, same field, different values -> conflicting with both spans", () => {
    const first = "requires assistance with the upper body";
    const second = "Staff assist with buttons and zips";
    const result = verify(NOTE_DRESSING, [
      { field_key: "dressing", quote: second, value: "dependent" },
      { field_key: "dressing", quote: first, value: "assistance" },
    ]);

    const f = field(result, "dressing");
    expect(f.state).toBe("conflicting");
    expect(f.value).toBeNull();
    expect(f.spans).toHaveLength(2);
    expect(f.spans[0].start).toBeLessThan(f.spans[1].start);
    expect(f.spans[0].text).toBe(first);
    expect(f.spans[0].value).toBe("assistance");
    expect(f.spans[1].text).toBe(second);
    expect(f.spans[1].value).toBe("dependent");
    expect(result.rejected).toEqual([]);
  });

  it("8. an empty candidate array leaves all eight fields insufficient_evidence", () => {
    const result = verify(NOTE_MOBILITY, []);

    expect(result.fields).toHaveLength(8);
    expect(result.fields.map((f) => f.field_key)).toEqual([...FIELD_KEYS]);
    for (const f of result.fields) {
      expect(f.state).toBe("insufficient_evidence");
      expect(f.value).toBeNull();
      expect(f.spans).toEqual([]);
    }
    expect(result.rejected).toEqual([]);
  });

  it("9. matches a Finnish NFD quote against an NFC note and returns original offsets", () => {
    const note = "Asiakas syö itsenäisesti ja liikkuu sisätiloissa.".normalize(
      "NFC",
    );
    const expected = "syö itsenäisesti".normalize("NFC");
    const modelQuote = expected.normalize("NFD");

    // Sanity: the two forms are genuinely different strings.
    expect(modelQuote).not.toBe(expected);
    expect(modelQuote.length).toBeGreaterThan(expected.length);
    expect(note.includes(modelQuote)).toBe(false);

    const result = verify(note, [
      { field_key: "eating", quote: modelQuote, value: "independent" },
    ]);

    const f = field(result, "eating");
    expect(f.state).toBe("proposed");
    expect(f.value).toBe("independent");
    expect(f.spans).toHaveLength(1);
    // Assert on the slice, not just on the numbers.
    expect(note.slice(f.spans[0].start, f.spans[0].end)).toBe(expected);
    expect(f.spans[0].text).toBe(expected);
    expect(result.rejected).toEqual([]);
  });

  it("10. matches across a line break and double spaces, returning the original text", () => {
    const note = "Patient needs\n  assistance  with dressing every morning.";
    const modelQuote = "needs assistance with dressing";
    const expected = "needs\n  assistance  with dressing";

    const result = verify(note, [
      { field_key: "dressing", quote: modelQuote, value: "assistance" },
    ]);

    const f = field(result, "dressing");
    expect(f.state).toBe("proposed");
    expect(f.spans).toHaveLength(1);
    expect(note.slice(f.spans[0].start, f.spans[0].end)).toBe(expected);
    expect(f.spans[0].text).toBe(expected);
    // The span stops after the last matched character, not after trailing space.
    expect(note.charAt(f.spans[0].end)).toBe(" ");
    expect(result.rejected).toEqual([]);
  });

  it('11. falls_last_30_days accepts "2" and rejects "a few" and "31"', () => {
    const note = "Two falls in the past month, both in the bathroom at night.";
    const quote = "Two falls in the past month";
    const result = verify(note, [
      { field_key: "falls_last_30_days", quote, value: "2" },
      { field_key: "falls_last_30_days", quote, value: "a few" },
      { field_key: "falls_last_30_days", quote, value: "31" },
    ]);

    const f = field(result, "falls_last_30_days");
    expect(f.state).toBe("proposed");
    expect(f.value).toBe("2");
    expect(f.spans).toHaveLength(1);
    expect(note.slice(f.spans[0].start, f.spans[0].end)).toBe(quote);

    expect(result.rejected).toEqual([
      {
        field_key: "falls_last_30_days",
        quote,
        value: "a few",
        reason: "value_not_in_enum",
      },
      {
        field_key: "falls_last_30_days",
        quote,
        value: "31",
        reason: "value_not_in_enum",
      },
    ]);
  });
});
