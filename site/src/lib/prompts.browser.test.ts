import { expect, it } from "vitest";
import readme from "../../../README.md?raw";
import auditDoc from "../../../docs/audit.md?raw";
import { AUDIT_PROMPT } from "./prompts";

/** A page's words with its line wraps folded. */
const flat = (text: string): string => text.replace(/\s+/g, " ");

it("the README, the audit guide and the site give one prompt", () => {
  // Guards: a reader pasting an older prompt from one of the three places.
  expect(flat(readme)).toContain(AUDIT_PROMPT);
  expect(flat(auditDoc)).toContain(AUDIT_PROMPT);
});
