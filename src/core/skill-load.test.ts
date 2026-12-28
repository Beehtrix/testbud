import { entries, keys, mapValues } from "remeda";
import { describe, expect, it } from "vitest";

import {
  SKILL_FILES,
  type SkillFile,
} from "../testing/skill-lacks.test-support.js";
import { MARKDOWN } from "./markdown-surfaces.js";
import type {
  SkillGap,
  SkillLoad,
  SkillLoadRules,
} from "./skill-load-rules.js";
import { skillLeftOut, type SkillLack } from "./skill-load.js";

const FILES: Readonly<Record<string, SkillFile>> = SKILL_FILES;

const rulesOf = (byGap: SkillLoadRules["byGap"]): SkillLoadRules => ({
  byGap,
  capturedFrom: "this test",
});
const all = (load: SkillLoad): Record<SkillGap, SkillLoad> => ({
  "no-header": load,
  "no-description": load,
  "null-description": load,
  "empty-description": load,
  "blank-description": load,
  "date-description": load,
  "non-text-description": load,
});
const LISTS_NONE = rulesOf(all("left-out"));
const LISTS_ALL = rulesOf(all("listed"));

const skillOf = (text: string, id?: string, path = "skills/s/SKILL.md") => ({
  entry: { path, ...(id === undefined ? {} : { id }) },
  text,
  record: MARKDOWN.skill(text, {}),
  // The check itself is tested in its own file.
  fenceIssue: /^name:/.test(text) ? {} : null,
});
const lackOf = (text: string, rules?: SkillLoadRules) =>
  skillLeftOut(skillOf(text), rules)?.lacks ?? null;

describe("skillLeftOut", () => {
  it("names what each file lacks, and nothing where it cannot tell", () => {
    expect(mapValues(FILES, ({ text }) => lackOf(text, LISTS_NONE))).toEqual(
      mapValues(FILES, ({ lacks }) => (lacks === "not-judged" ? null : lacks)),
    );
  });

  it.each(keys(all("listed")))("asks the harness about %s apart", (gap) => {
    const rules = rulesOf({ [gap]: "left-out" });
    const lacksOfGap: readonly (SkillLack | "not-judged" | null)[] =
      gap === "no-header" ? ["opening-line", gap] : [gap];
    // Guards: one harness's answer about one gap, charged for another.
    expect(mapValues(FILES, ({ text }) => lackOf(text, rules))).toEqual(
      mapValues(FILES, ({ lacks }) =>
        lacksOfGap.includes(lacks) ? lacks : null,
      ),
    );
  });

  it("claims nothing for a harness that lists them all, or was not measured", () => {
    // Guards: an adapter written before the fact existed, charged for a guess.
    for (const [name, { text }] of entries(FILES)) {
      expect(lackOf(text, LISTS_ALL), name).toBeNull();
      expect(lackOf(text, rulesOf({})), name).toBeNull();
      expect(lackOf(text), name).toBeNull();
    }
  });

  it("leaves alone a skill only a person starts, and an entry of a shared file", () => {
    expect(
      lackOf("---\ndisable-model-invocation: true\n---\nx", LISTS_NONE),
    ).toBeNull();
    // Guards: a file that holds several skills, read as one with no header.
    const shared = skillOf(SKILL_FILES["no-header"].text, "second");
    expect(skillLeftOut(shared, LISTS_NONE)).toBeNull();
  });

  it("does not judge a SKILL.md at the root", () => {
    // Guards (P0): a repository's own page, charged as a skill nobody is offered.
    for (const { text } of Object.values(FILES))
      expect(
        skillLeftOut(skillOf(text, undefined, "SKILL.md"), LISTS_NONE),
      ).toBeNull();
  });

  it("does not judge an empty file", () => {
    expect(lackOf("\n \n", LISTS_NONE)).toBeNull();
  });
});
