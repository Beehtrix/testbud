/**
 * THE PRICES — what each class of finding costs the grade, in one table. A rule
 * module puts a key of it on a finding (`Finding.price`); several rules may
 * share one (a skill the model is never offered, for a missing `---` line or
 * for a missing description), and `CLASS_MAX` (`../core/price.ts`) caps what one
 * class may cost in all. A price absent here does not compile (`./index.ts`).
 *
 * `evidence` is required and says how we know the finding is worth its points.
 * Until someone measures it the honest answer is the issue that will
 * (`UNMEASURED`): never write `fact` or `rate` for a price nobody checked.
 *
 * The KEY ORDER breaks ties between rows of equal cost, in every report.
 */
import type { Price, PriceEvidence } from "../core/price.js";

/** The mistake's cost by what it does: nothing runs, a unit is lost, a reference is dead, a footgun. */
const NEVER_RUNS = 15;
const LOST_UNIT = 10;
const DEAD_REFERENCE = 8;
const FOOTGUN = 5;

/** What a leaking unit costs: a ding, not a fail. Nothing proves the data leaves. */
const LEAK = 10;
/** What every assessed unit leaking costs in all: a C, never an automatic F. */
const LEAK_ALL = 30;

const UNMEASURED = {
  known: "todo",
  issue: "testbud#674",
} as const satisfies PriceEvidence;

const CAN_LEAK = "read private data, take in outside content and send data out";

/**
 * What `found` leaking units cost: {@link LEAK} each, and never more than their
 * share of {@link LEAK_ALL} out of what was assessed. Without the share, 17 and
 * 35 units of 35 would both hit the class cap, and halving the exposure would
 * show as no change. Never a free 0.
 */
const leakPenalty = (found: number, assessed: number): number => {
  const share = (LEAK_ALL * found) / Math.max(assessed, found);
  return Math.max(1, Math.round(Math.min(LEAK * found, share)));
};

export const PRICES = {
  "trifecta-unit": {
    ring: "Safety",
    points: LEAK,
    total: leakPenalty,
    // An exposure, not a breakage: everything still runs.
    caps: false,
    repeats: "each",
    label: `skill(s) that can ${CAN_LEAK} without asking you, so a prompt injection could leak your secrets`,
    short: "skill(s) that can leak data without asking you",
    explain: `Their \`allowed-tools:\` approves in advance the tools that ${CAN_LEAK}, so a prompt injection could leak your secrets (the "lethal trifecta").`,
    row: {
      one: "skill can leak data without asking",
      many: "skills can leak data without asking",
    },
    resolves: null,
    evidence: UNMEASURED,
  },
  import: {
    ring: "Truthfulness",
    points: DEAD_REFERENCE,
    caps: false,
    repeats: "each",
    label:
      "instruction import(s) naming a file that is not there (missing, or wrong letter case)",
    row: {
      one: "import names a missing file",
      many: "imports name a missing file",
    },
    resolves: "imports",
    evidence: UNMEASURED,
  },
  "missing-hook": {
    ring: "Truthfulness",
    points: NEVER_RUNS,
    caps: true,
    repeats: "each",
    label: "hook script(s) missing (never run)",
    row: { one: "hook script is missing", many: "hook scripts are missing" },
    resolves: "hooks",
    evidence: UNMEASURED,
  },
  "hook-event": {
    ring: "Structure",
    points: NEVER_RUNS,
    caps: true,
    repeats: "each",
    label: "hook(s) on an unknown event (never fire)",
    row: {
      one: "hook has an unknown event",
      many: "hooks have an unknown event",
    },
    resolves: "hooks",
    evidence: UNMEASURED,
  },
  "skill-left-out": {
    ring: "Triggering",
    points: LOST_UNIT,
    caps: true,
    repeats: "each",
    label: "skill(s) the model is never offered (no header or description)",
    row: {
      one: "skill is hidden from the model",
      many: "skills are hidden from the model",
    },
    resolves: null,
    evidence: {
      known: "fact",
      because:
        "each harness's own program was run on a skill with each gap, and only a gap it leaves out of the model's list is charged (src/core/skill-load.ts)",
    },
  },
  "dead-tool": {
    ring: "Structure",
    points: DEAD_REFERENCE,
    caps: true,
    // A wrong name copied into 80 agents is one mistake, fixed once (#1100).
    repeats: "per-mistake",
    label: "unavailable agent tool name(s) (typo / never-available)",
    row: {
      one: "agent tool does not exist",
      many: "agent tools do not exist",
    },
    resolves: "tools",
    evidence: UNMEASURED,
  },
  "disallowed-typo": {
    ring: "Structure",
    points: FOOTGUN,
    caps: false,
    repeats: "each",
    label: "disallowedTools typo(s) that block nothing",
    row: {
      one: "blocked tool is misspelled",
      many: "blocked tools are misspelled",
    },
    resolves: "tools",
    evidence: UNMEASURED,
  },
  "allowed-tools-typo": {
    ring: "Structure",
    points: FOOTGUN,
    caps: false,
    repeats: "each",
    label: "skill allowed-tools typo(s), approving nothing",
    row: {
      one: "allowed tool is misspelled",
      many: "allowed tools are misspelled",
    },
    resolves: "tools",
    evidence: UNMEASURED,
  },
  frontmatter: {
    ring: "Structure",
    points: LOST_UNIT,
    caps: true,
    repeats: "each",
    label: "surface(s) missing required frontmatter",
    row: {
      one: "required field is missing",
      many: "required fields are missing",
    },
    resolves: null,
    evidence: UNMEASURED,
  },
  "frontmatter-value": {
    ring: "Structure",
    points: FOOTGUN,
    // The agent still runs, on the default.
    caps: false,
    repeats: "each",
    label: "agent(s) with an invalid model/color (silent fallback)",
    row: {
      one: "agent has a bad model or color",
      many: "agents have a bad model or color",
    },
    resolves: null,
    evidence: UNMEASURED,
  },
  "mcp-server": {
    ring: "Structure",
    points: DEAD_REFERENCE,
    caps: true,
    repeats: "each",
    label:
      "MCP config problem(s): a server with no command/url, or a file that does not parse",
    row: { one: "MCP config problem", many: "MCP config problems" },
    resolves: "MCP",
    evidence: UNMEASURED,
  },
  "mcp-hook": {
    ring: "Structure",
    points: DEAD_REFERENCE,
    caps: true,
    repeats: "each",
    label:
      "mcp_tool hook(s) incomplete, or calling a server by a name it does not run under",
    row: { one: "MCP hook never runs", many: "MCP hooks never run" },
    resolves: "MCP",
    evidence: UNMEASURED,
  },
  fence: {
    ring: "Structure",
    points: LOST_UNIT,
    // The model is still offered these; one it is not costs "skill-left-out".
    caps: false,
    repeats: "each",
    label: "skill header(s) ignored: no opening `---` line",
    row: { one: "skill header is ignored", many: "skill headers are ignored" },
    resolves: null,
    evidence: UNMEASURED,
  },
  "plugin-layout": {
    ring: "Structure",
    points: LOST_UNIT,
    caps: true,
    repeats: "each",
    label:
      "folder(s) inside the plugin's manifest folder, which the harness never loads",
    row: {
      one: "folder is in the wrong place",
      many: "folders are in the wrong place",
    },
    resolves: null,
    evidence: UNMEASURED,
  },
  "hook-block": {
    ring: "Structure",
    points: NEVER_RUNS,
    caps: true,
    repeats: "each",
    label: "hook(s) seeming to block but silently letting the call through",
    row: {
      one: "hook does not really block",
      many: "hooks do not really block",
    },
    resolves: null,
    evidence: UNMEASURED,
  },
  "dead-matcher": {
    ring: "Structure",
    points: NEVER_RUNS,
    caps: true,
    repeats: "each",
    label:
      "hook matcher(s) not firing as written (dead, or too narrow for real MCP names)",
    row: { one: "hook never fires", many: "hooks never fire" },
    resolves: "hooks",
    evidence: UNMEASURED,
  },
} as const satisfies Readonly<Record<string, Price>>;

/** A price's name: what a rule may declare and put on a finding. */
export type PriceId = keyof typeof PRICES;
