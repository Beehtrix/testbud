import { describe, expect, it } from "vitest";

import { findingText } from "./finding.js";

describe("the subject of a finding, in the line that opens with its file", () => {
  it.each([
    { path: "agents/a.md", subject: "a.md", message: "no name", said: false },
    { path: "h.json", subject: "ghost", message: 'no "ghost"', said: false },
    { path: "h.json", subject: "Stop", message: "no hook", said: true },
    { path: "ab.md", subject: "b.md", message: "no name", said: true },
  ])("$path, $subject, $message: $said", ({ said, ...finding }) => {
    const text = findingText({
      kind: "finding",
      harnesses: ["any"],
      ...finding,
    });
    const { subject, message } = finding;
    expect(text).toBe(said ? `${subject}: ${message}` : message);
  });
});
