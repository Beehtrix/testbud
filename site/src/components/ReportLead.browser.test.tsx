/**
 * The report's headline and the first item under it name one finding: the
 * verdict's `lead` is the line its ring prints first, and "Do these first"
 * opens on it whenever no auto-fix ranks above it. Checked on every baked
 * example, so the demo can never headline one trifecta count and list another.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Report, SAMPLE, type AuditReport } from "@testbud/report-view";
import { FEATURED } from "@/demo/featured";

afterEach(cleanup);

describe("the headline and the first item name one finding", () => {
  for (const f of FEATURED) {
    it(f.slug, () => {
      const { lead } = f.report.verdict;
      if (lead === undefined || lead === null) return;
      if (f.report.recommendations.length > 0) return;
      const { container } = render(<Report data={f.report} />);
      const first = container.querySelector(
        '[aria-labelledby="report-todo"] ol > li',
      );
      // Guards: "Do these first" opening on a finding other than the headline's.
      expect(first?.textContent).toContain(lead);
    });
  }
});

describe("a charged finding with no fix card", () => {
  const structural = "1 folder the harness never loads";
  const report = (recommendations: AuditReport["recommendations"]) => ({
    ...SAMPLE,
    recommendations,
    score: {
      ...SAMPLE.score,
      categories: SAMPLE.score.categories.map((c) =>
        c.key === "Structure"
          ? { ...c, score: 90, findings: [structural] }
          : { ...c, score: c.score === null ? null : 100, findings: [] },
      ),
    },
  });
  const todo = (data: AuditReport) =>
    render(<Report data={data} />).container.querySelector(
      '[aria-labelledby="report-todo"]',
    )?.textContent;

  it("is listed under its ring when the report has no card at all", () => {
    // Guards: a repo losing points with an empty "Do these first".
    expect(todo(report([]))).toContain(structural);
    expect(todo(report([]))).toContain("Integrity");
  });

  it("is left to the cards when there are some", () => {
    // Guards: one problem listed twice, as a card and in other words.
    expect(todo(report(SAMPLE.recommendations))).not.toContain(structural);
  });
});
