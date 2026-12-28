/**
 * What a harness does with a skill whose file lacks its header or its
 * description: a harness fact, recorded on the dialect
 * (`HarnessDialect.experimental_skillLoad`) and read before such a skill is
 * said to be missing from the model's list.
 *
 * The answers differ per harness, measured on the real programs: Claude Code
 * lists every one of them (the first line of the text stands in for the
 * description), Codex lists none, OpenCode lists the one without a description.
 *
 * WHAT IT DOES NOT JUDGE, so that a listed skill is never called missing: a
 * header that does not parse, one that opens in an unusual way (`---` with
 * trailing spaces, a comment or a blank line above it: testbud#1615), a skill
 * only a person starts, an empty file, and a `SKILL.md` at the root of what is
 * read, which is a skill to whoever points at that folder and a plain document
 * to an agent started there (Codex 0.153.0 lists none). A description that is not text (a number,
 * a date) is there: Codex lists it.
 */
import { readFrontmatter } from "./frontmatter-read.js";
import { SESSION_SKILL_FILE } from "./layout.js";
import type { ReadSurface } from "./read-surface.js";

/**
 * Whether the model is offered the skill, or never hears of it.
 *
 * @beta
 */
export type SkillLoad = "listed" | "left-out";

/**
 * What a harness does with a skill that lacks a part, with the program it was
 * measured on.
 *
 * @beta
 */
export interface SkillLoadRules {
  /** A file with no `---` header. */
  readonly withoutHeader: SkillLoad;
  /** A header with no `description`, or an empty one. */
  readonly withoutDescription: SkillLoad;
  /** e.g. `"codex debug prompt-input, codex-cli 0.180.0, 2026-12-28"`. */
  readonly capturedFrom: string;
}

/**
 * What a skill's file lacks: the `---` line above its fields, any header at
 * all, or a description in the header it has.
 */
export type SkillLack = "opening-line" | "header" | "description";

/** Why a harness leaves a skill out of the model's list. */
export interface SkillLeftOut {
  readonly lacks: SkillLack;
}

type SkillText = Pick<ReadSurface<"skill">, "entry" | "text" | "record"> & {
  /** What the check for a missing opening `---` said of the file. */
  readonly fenceIssue: object | null;
};

/** The start of a header, or of a comment one may follow. */
const HEADER_MAY_FOLLOW = /^(?:---|<!--)/;

/** What a file with no header the harness reads lacks; an odd opening says nothing. */
function headerLack({ text, fenceIssue }: SkillText): SkillLack | null {
  if (fenceIssue !== null) return "opening-line";
  const start = text.replace(/^\uFEFF/, "").trimStart();
  return start === "" || HEADER_MAY_FOLLOW.test(start) ? null : "header";
}

/** A value the author wrote, whatever its type; YAML's `null` is none. */
const isWritten = (value: unknown): boolean =>
  typeof value === "string"
    ? value.trim() !== ""
    : value !== undefined && value !== null;

function descriptionLack({ entry, text, record }: SkillText): SkillLack | null {
  if (isWritten(record.description)) return null;
  // The record holds only text; the file may say a date. An entry of a shared
  // file has no header of its own to ask.
  const header = entry.id === undefined ? readFrontmatter(text).data : null;
  return isWritten(header?.["description"]) ? null : "description";
}

/** What the skill's own file lacks, whichever harness reads it. */
function skillLack(skill: SkillText): SkillLack | null {
  const { entry, record } = skill;
  if (record.userInvoked === true || entry.path === SESSION_SKILL_FILE)
    return null;
  switch (record.header?.kind ?? "loaded") {
    case "absent":
      return entry.id === undefined ? headerLack(skill) : null;
    case "loaded":
    case "loaded-lenient":
      return descriptionLack(skill);
    case "dropped":
      return null;
  }
}

/** Each lack as a person reads it, after the skill's name. */
export const LACK_TEXT: { readonly [K in SkillLack]: string } = {
  "opening-line": "its header has no opening `---` line",
  header: "it has no `---` header",
  description: "its header has no description",
};

const LOAD_OF = {
  "opening-line": "withoutHeader",
  header: "withoutHeader",
  description: "withoutDescription",
} as const satisfies Readonly<Record<SkillLack, keyof SkillLoadRules>>;

/**
 * Why the harness never offers this skill to the model, or `null` when it does
 * or testbud cannot tell. A harness without the rules has nothing claimed of it.
 */
export function skillLeftOut(
  skill: SkillText,
  rules: SkillLoadRules | undefined,
): SkillLeftOut | null {
  if (rules === undefined) return null;
  const lacks = skillLack(skill);
  return lacks !== null && rules[LOAD_OF[lacks]] === "left-out"
    ? { lacks }
    : null;
}
