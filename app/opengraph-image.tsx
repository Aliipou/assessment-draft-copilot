import { ImageResponse } from "next/og";

export const alt =
  "Assessment draft copilot — a care note with one phrase underlined as evidence, and the field it supports beside it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PAPER = "#F4F6F4";
const INK = "#17211D";
const RULE = "#D3DBD4";
const EVIDENCE = "#2F6F5E";
const MUTED = "#5E6D65";

/**
 * The card someone sees before they see the app.
 *
 * It shows the actual mechanism rather than a logo: a sentence from a note, the
 * clause that was verified underlined in place, and the field it supports. If a
 * reader takes only the preview and never clicks, they should still have
 * understood what the thing does.
 */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: PAPER,
          color: INK,
          padding: "72px 80px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 24,
              letterSpacing: 4,
              textTransform: "uppercase",
              color: INK,
            }}
          >
            Assessment draft copilot
          </div>
          <div style={{ fontSize: 20, color: MUTED, marginTop: 12 }}>
            Prototype · not an interRAI product · no real patient data
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 40, lineHeight: 1.45 }}>
            Needed help from one carer
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 40,
              lineHeight: 1.45,
              borderBottom: `3px solid ${EVIDENCE}`,
              paddingBottom: 6,
              alignSelf: "flex-start",
            }}
          >
            to get out of the bed and across into the chair
          </div>

          <div style={{ display: "flex", alignItems: "center", marginTop: 34 }}>
            <div style={{ fontSize: 26, color: MUTED }}>transfer_bed_chair</div>
            <div style={{ fontSize: 26, color: MUTED, margin: "0 14px" }}>·</div>
            <div style={{ fontSize: 26, color: EVIDENCE }}>assistance</div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: `2px solid ${RULE}`,
            paddingTop: 24,
            fontSize: 22,
            color: MUTED,
          }}
        >
          <div style={{ display: "flex" }}>
            The model may not state a value. Only point at the words.
          </div>
          <div style={{ display: "flex" }}>Every value verified in the note</div>
        </div>
      </div>
    ),
    size,
  );
}
