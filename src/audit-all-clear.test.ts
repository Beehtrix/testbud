/**
 * A hook event testbud does not know (`src/audit-all-clear.ts`,
 * `src/audit-fix-first.ts`): it is said once, under the rings, and never takes
 * a Fix-first slot, because the gap may be testbud's and there is no edit to
 * offer. A name near a real event keeps its slot: there the edit is known.
 */
import { expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { coverageOf, underRingLines } from "./audit-all-clear.js";
import { fixSlots } from "./audit-fix-first.js";
import type { FixScan } from "./audit-fix-source.js";
import { auditScore } from "./audit-score.js";
import type { HarnessAdapter } from "./core/adapter.js";
import { applyRules, gradedView } from "./core/apply-rules.js";
import { defaultSeverities } from "./core/rule.js";
import { diskView } from "./host/disk-view.io.js";
import { ruleResolver } from "./overrides.js";
import { RULES, RULE_GROUPS } from "./rules/index.js";
import { plain } from "./term-render.js";
import { sharedSuite } from "./testing/harnesses.test-support.js";
import { fixtureDir } from "./testing/plugin-dir.test-support.js";
import { scanOne } from "./testing/scan-one.test-support.js";

const echo = [{ hooks: [{ type: "command", command: "echo hi" }] }];

/** The audit's scan of a plugin whose hooks file registers `events`. */
function scanWith(adapter: HarnessAdapter, events: readonly string[]): FixScan {
  const entry = adapter.layout.hookFiles?.[0];
  if (entry?.kind !== "file") throw new Error("no hooks file on this harness");
  const dir = mkdtempSync(join(tmpdir(), "testbud-all-clear-"));
  try {
    fixtureDir(dir, adapter.layout);
    mkdirSync(dirname(join(dir, entry.path)), { recursive: true });
    writeFileSync(
      join(dir, entry.path),
      JSON.stringify({
        hooks: Object.fromEntries(events.map((e) => [e, echo])),
      }),
    );
    return gradedView(
      applyRules(
        RULES,
        RULE_GROUPS,
        ruleResolver(defaultSeverities(RULES)),
        scanOne(diskView(dir), adapter),
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const slotsText = (r: FixScan): string =>
  JSON.stringify(fixSlots(r, auditScore(r), RULES));
const underRings = (r: FixScan): string =>
  underRingLines(r, [], plain).join("\n");

sharedSuite("a hook event testbud does not know", (adapter) => {
  it("is named under the rings and takes no Fix-first slot", () => {
    const r = scanWith(adapter, ["BrandNewThing", "SessionStart"]);
    // Guards: "testbud is out of date" printed as the first thing to fix.
    expect(slotsText(r)).not.toContain("BrandNewThing");
    expect(underRings(r)).toContain("BrandNewThing");
  });

  it("takes back the all-clear on its own", () => {
    // No hook at all, so no other line of the audit makes the coverage partial.
    const clean = scanWith(adapter, []);
    const { vocabularyNotes } = scanWith(adapter, ["BrandNewThing"]);
    expect(coverageOf(true, clean)).toBe("full");
    // Guards: an all-clear over an event nothing checked.
    expect(coverageOf(true, { ...clean, vocabularyNotes })).toBe("partial");
  });

  it("near a real event keeps its slot and is not called unknown", () => {
    const r = scanWith(adapter, ["SessionStarted"]);
    expect(slotsText(r)).toContain("SessionStarted");
    expect(underRings(r)).not.toContain("SessionStarted");
  });

  it("is not claimed of an event testbud knows", () => {
    const r = scanWith(adapter, ["SessionStart"]);
    expect(underRings(r)).not.toContain("does not know");
  });
});
