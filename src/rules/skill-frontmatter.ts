/**
 * `skill-frontmatter` — a SKILL.md with no `name` or `description` of its own.
 *
 * Two findings, by what the harness does with the skill. One that leaves it out
 * of the model's list has lost it: priced, and never told "it still loads". One
 * that falls back to the folder name and the first paragraph still offers it:
 * a recommendation, free. A header that only misses its opening line is
 * `skill-missing-fence`'s to price. See docs/rules/skill-frontmatter.md.
 */
import { hasAtLeast } from "remeda";

import { defineRule, type Finding, type ScanInput } from "../core/rule.js";
import { neverOffered } from "../core/skill-load.js";

type Skill = ScanInput["skills"][number];
type Said = Finding<"skill-left-out">;

function lost(skill: Skill): readonly Said[] {
  const { name, path, id, fenceIssue, leftOut } = skill;
  if (leftOut === null || fenceIssue !== null) return [];
  const fix = neverOffered(name, leftOut.lacks);
  return [
    {
      kind: "finding",
      path,
      ...(id === undefined ? {} : { id }),
      subject: name,
      message: fix.cause,
      price: "skill-left-out",
      fix,
      harnesses: leftOut.harnesses,
    },
  ];
}

/** The recommendation, for the harnesses that do offer the skill. */
function recommended(
  { skills }: ScanInput,
  issue: ScanInput["skillMetaIssues"][number],
): readonly Said[] {
  const { path, id, missing } = issue;
  const skill = skills.find((s) => s.path === path && s.id === id);
  const leftOutBy: readonly string[] = skill?.leftOut?.harnesses ?? [];
  const harnesses = issue.harnesses.filter((h) => !leftOutBy.includes(h));
  if (!hasAtLeast(harnesses, 1)) return [];
  return [
    {
      kind: "finding",
      path,
      ...(id === undefined ? {} : { id }),
      subject: skill?.name ?? path,
      message: `no explicit frontmatter ${missing.join(" / ")}; recommended for a reliable trigger surface (it still loads via the dir-name / first-paragraph fallback).`,
      harnesses,
    },
  ];
}

export const skillFrontmatter = defineRule({
  id: "skill-frontmatter",
  group: "nudge",
  bucket: "structural-closed",
  surface: ["skill"],
  defaultSeverity: "warn",
  cure: "edit",
  summary:
    "A SKILL.md declares an explicit name + description (reliable trigger).",
  detector: "skillMetaIssuesFor",
  upstreamPrevention: "skill() compiler emits name + description",
  prices: ["skill-left-out"],
  findings: (scan) => [
    ...scan.skills.flatMap(lost),
    ...scan.skillMetaIssues.flatMap((i) => recommended(scan, i)),
  ],
});
