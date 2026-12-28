import { entries, mapValues } from "remeda";
import { describe, expect, it } from "vitest";

import {
  SKILL_FILES,
  type SkillFile,
} from "../testing/skill-lacks.test-support.js";
import { MARKDOWN } from "./markdown-surfaces.js";
import { skillLeftOut, type SkillLoadRules } from "./skill-load.js";

const FILES: Readonly<Record<string, SkillFile>> = SKILL_FILES;

const LISTS_NONE: SkillLoadRules = {
  withoutHeader: "left-out",
  withoutDescription: "left-out",
  capturedFrom: "this test",
};
const LISTS_ALL: SkillLoadRules = {
  withoutHeader: "listed",
  withoutDescription: "listed",
  capturedFrom: "this test",
};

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

  it("asks the harness about the header and the description apart", () => {
    const { text: headless } = SKILL_FILES["no-opening"];
    const { text: undescribed } = SKILL_FILES["no-description"];
    const only = (key: "withoutHeader" | "withoutDescription") => ({
      ...LISTS_ALL,
      [key]: "left-out" as const,
    });
    expect(lackOf(headless, only("withoutDescription"))).toBeNull();
    expect(lackOf(headless, only("withoutHeader"))).toBe("opening-line");
    expect(lackOf(undescribed, only("withoutHeader"))).toBeNull();
    expect(lackOf(undescribed, only("withoutDescription"))).toBe("description");
  });

  it("claims nothing for a harness that lists them all, or has no rules", () => {
    // Guards: an adapter written before the fact existed, charged for a guess.
    for (const [name, { text }] of entries(FILES)) {
      expect(lackOf(text, LISTS_ALL), name).toBeNull();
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
