/**
 * What a harness does with a skill whose file lacks its header or its
 * description: a harness fact, recorded on the dialect
 * (`HarnessDialect.experimental_skillLoad`) and read before such a skill is
 * said to be missing from the model's list.
 *
 * The answers differ per harness, measured on the real programs: Claude Code
 * lists every one of them (the first line of the text stands in for the
 * description). Codex leaves out a description of spaces and lists a number,
 * Cursor does the opposite, OpenCode leaves out a missing description and lists
 * an empty one, and Copilot fills in a missing one from the text but refuses a
 * bare `description:`. So each gap is asked about apart.
 *
 * WHAT IT DOES NOT JUDGE, so that a listed skill is never called missing: a
 * header that does not parse, one that opens in an unusual way (`---` with
 * trailing spaces, a comment or a blank line above it: testbud#1615), a
 * description that is a list, a skill only a person starts, an empty file, and
 * a `SKILL.md` at the root of what is read, which is a skill to whoever points
 * at that folder and a plain document to an agent started there (Codex 0.153.0
 * lists none).
 */
import { readFrontmatter } from "./frontmatter-read.js";
import { SESSION_SKILL_FILE } from "./layout.js";
import type { ReadSurface } from "./read-surface.js";
import type { SkillGap, SkillLoadRules } from "./skill-load-rules.js";

/**
 * What a skill's file lacks, as it is reported: its gap, and for a header that
 * only misses the `---` line above its fields, that line.
 */
export type SkillLack = "opening-line" | SkillGap;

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
  return start === "" || HEADER_MAY_FOLLOW.test(start) ? null : "no-header";
}

function textGap(text: string): SkillGap | null {
  if (text === "") return "empty-description";
  return text.trim() === "" ? "blank-description" : null;
}

/** The gap of a value that is no text; a list or a map is not judged. */
function otherGap(value: unknown): SkillGap | null {
  if (value === null) return "null-description";
  if (value instanceof Date) return "date-description";
  return typeof value === "object" ? null : "non-text-description";
}

/** The gap of a `description` as YAML reads it. */
function descriptionGap(value: unknown): SkillGap | null {
  if (value === undefined) return "no-description";
  return typeof value === "string" ? textGap(value) : otherGap(value);
}

function descriptionLack({ entry, text, record }: SkillText): SkillLack | null {
  // The record holds only text; the file may say a date. An entry of a shared
  // file has no header of its own to ask.
  const header = entry.id === undefined ? readFrontmatter(text).data : null;
  const said = header?.["description"];
  return descriptionGap(said === undefined ? record.description : said);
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
  "no-header": "it has no `---` header",
  "no-description": "its header has no description",
  "null-description": "nothing follows its `description:`",
  "empty-description": "its description is empty",
  "blank-description": "its description is blank",
  "date-description": "its description is a date",
  "non-text-description": "its description is not text",
};

/** The edit that ends each lack. */
const LACK_FIX: { readonly [K in SkillLack]: string } = {
  "opening-line": "Put a `---` line above its header and one below it",
  "no-header":
    "Add a `---` header with a `description:` that says when to use it",
  "no-description": "Add a `description:` that says when to use it",
  "null-description": "Say after its `description:` when to use it",
  "empty-description": "Say in its `description:` when to use it",
  "blank-description": "Say in its `description:` when to use it",
  "date-description": "Say in its `description:` when to use it, not a date",
  "non-text-description":
    "Say in its `description:` when to use it, in words or in quotes",
};

/** A skill left out of the model's list: why, and the edit that brings it back. */
export const neverOffered = (name: string, lacks: SkillLack) =>
  ({
    surface: name,
    cause: `the model is never offered "${name}": ${LACK_TEXT[lacks]}`,
    edit: LACK_FIX[lacks],
    confidence: "likely",
  }) as const;

const gapOf = (lack: SkillLack): SkillGap =>
  lack === "opening-line" ? "no-header" : lack;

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
  return lacks !== null && rules.byGap[gapOf(lacks)] === "left-out"
    ? { lacks }
    : null;
}
