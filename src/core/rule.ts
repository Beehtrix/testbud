/**
 * THE RULE PORT — what a lint rule IS, as core sees it. Core declares it; each
 * rule implements it as a module in `src/rules/<id>.ts`; `src/rules/index.ts`
 * assembles the set; and only a composition root (`src/cli-main.ts`, the
 * browser demo's entry) hands that set to the generic machinery here — the
 * config schema (`configFor`), the presets, `init`'s policy, and (next) the
 * scan's rule findings. The same shape as the harness ports: core never imports
 * a rule, never spells a rule id and never names a group, and three ESLint
 * fences hold that (`local/no-rule-ids`, `local/no-group-names`, the
 * `boundaries` rule layer — see `eslint.config.mjs`).
 *
 * WHY NOT A REGISTRY IN CORE. One was proposed and rejected (2026-10-14): a
 * `core/rule-registry.ts` importing every rule moves the list into one file but
 * leaves core depending on the rules, which is the dependency this port exists
 * to remove (`.claude/skills/hexagonal-architecture/SKILL.md`, mistake 2).
 *
 * WHY THE DETECTOR STAYS IN CORE. A detector (`skillResourceIssues`,
 * `lethalTrifectaIssues`) is a domain capability — a pure function over a
 * parsed artifact, shared by `lint` and `audit` (one-detector-no-drift). What a
 * rule module adds is the POLICY around it: its id, group, default, cure, and
 * how a finding reads.
 *
 * Harness-agnostic data; no adapter fact.
 */
import type { z } from "zod";
import type { SkillResourceFinding } from "./skill-resources.js";
import type { AllowedToolEntry } from "./allowed-tools.js";
import type { UnresolvedImport } from "./instruction-imports.js";
import type { DeadReference } from "./instruction-references.js";
import type { DocumentedCommand } from "./documented-commands.js";
import type { HookSwitchState } from "./hook-status.js";
import type { ProjectFacts } from "./project-facts.js";
import type { Held } from "./held.js";
import type { NonEmpty } from "./harness-evidence.js";
import type { ClassCost, PriceTable } from "./price.js";
import type { UnclaimedSurfaceFinding } from "./surface-discovery.js";
import type { SkillLack } from "./skill-load.js";
import type { SourceLocation } from "./matcher-location.js";
import type { HookMatcherKind } from "./hook-matcher.js";
import type { TermVerdict } from "./vocabulary.js";

/**
 * The decidability class of a defect — the single fact that sets its ceiling.
 *
 * - `structural-closed` — decidable from the artifact's own content over a CLOSED
 *   vocabulary; a TYPE could make it impossible for authors who route through the
 *   typed constructor. Ceiling: unrepresentable / won't-typecheck.
 * - `external-decidable` — decidable, but needs the EXTERNAL world (the
 *   filesystem, a linter catalog, another file/server). No type can read those,
 *   so the ceiling is a hard ERROR at compile-cross-ref or lint — never a type.
 * - `heuristic-behavioral` — undecidable or a fuzzy proxy ("are these too
 *   similar?", "does this fire?"). Ceiling: a WARNING or a model-MEASUREMENT. By
 *   the math, not by laziness; an `error` here would cry wolf.
 *
 * The bucket is the CEILING; `defaultSeverity` is where the rule sits TODAY. A
 * bucket-A/B rule at `warn` is a CANDIDATE for promotion to `error`; a bucket-C
 * rule at `warn` is permanent.
 */
export type RuleBucket =
  | "structural-closed"
  | "external-decidable"
  | "heuristic-behavioral";

/**
 * The strongest severity a rule of this bucket may run at in lint. A preset
 * never raises a rule past it (#950): a heuristic at `error` cries wolf.
 */
export function bucketCeiling(bucket: RuleBucket): "error" | "warn" {
  switch (bucket) {
    case "structural-closed":
    case "external-decidable":
      return "error";
    case "heuristic-behavioral":
      return "warn";
  }
}

/**
 * The artifact surface a rule reads (coarse; a rule may span several). The
 * first is the one it needs: where no harness of the run has it, the rule does
 * not apply.
 */
export type RuleSurface =
  | "instruction"
  | "skill"
  | "subagent"
  | "hook"
  | "output-style"
  | "mcp"
  | "plugin"
  | "docs";

/** Where a rule sits by default — `"off"` is the normalized form of `false`. */
export type RuleDefaultSeverity = "error" | "warn" | "off";

/**
 * What fixes a rule's finding: `"edit"` (the user edits their own file), a CLI
 * verb, or a public export. Data, so a test can hold the line that a rule ON by
 * default is never curable only through an `experimental_` export.
 */
export type RuleCure =
  | "edit"
  | { readonly cli: "compile" | "init" }
  | { readonly export: string };

/**
 * One finding as every surface prints it — `lint`'s line, `audit`'s terminal
 * block, the `AuditReport` JSON and the HTML report all read this one shape, so
 * they cannot drift on what a finding says. It names the harnesses it is true
 * for: a repository two harnesses read is one report, and a finding can hold for
 * one of them only.
 *
 * `P` is the prices it may carry: none unless the rule declares them
 * ({@link RuleSpec.prices}), so a rule cannot charge what it does not declare.
 */
export type Finding<P extends string = never> = Held<{
  /**
   * `finding` — what the rule reports (`✗`/`⚠`, counted at the rule's
   * severity); `note` — informational, never counted, so it never fails CI.
   */
  readonly kind: "finding" | "note";
  /** The ONE file to fix, relative to the scanned directory. */
  readonly path: string;
  /** 1-based line in that file, when the rule knows it. */
  readonly line?: number;
  /** Which entry of `path`, when one file holds several. */
  readonly id?: string;
  /** Other files that explain it: the second skill of a pair, the config behind a script. */
  readonly related?: readonly FindingPlace[];
  /** The surface the finding is about (a skill's name). */
  readonly subject: string;
  /** What is wrong and, for a note, how to cure it — one sentence. */
  readonly message: string;
  /** What it costs the grade: a key of the price table. Absent: nothing. */
  readonly price?: P;
  /** What the findings of ONE mistake share, for a price that counts mistakes. */
  readonly mistake?: string;
  /**
   * The unit inherits the problem from the session it runs in, and this is what
   * would end it there. `lint` says all of a rule's such findings in one line
   * ({@link RuleSpec.inherited}): the risk is the session's (#539).
   */
  readonly inherited?: { readonly edit: string };
  /** The fix `audit` and `optimize` recommend; absent when they recommend none. */
  readonly fix?: FindingFix;
  /** The finding and its edit in a few words, for the first screen. */
  readonly brief?: { readonly problem: string; readonly edit: string | null };
}>;

/** A finding of any rule, whatever its prices. */
export type AnyFinding = Finding<string>;

/** A file, and which entry of it. */
export interface FindingPlace {
  readonly path: string;
  readonly id?: string;
}

/** A recommended fix. */
export interface FindingFix {
  /** What to fix: a skill, a subagent, a hook event, a script. */
  readonly surface: string;
  /** Why, in words that stand without the finding's file. */
  readonly cause: string;
  readonly edit: string;
  /** `likely`: a certain dead end; `possible`: it may be fine where it runs. */
  readonly confidence: "likely" | "possible";
}

/**
 * What a rule module reads off a scan — the part of the loaded harness that
 * migrated rules need, typed HERE so a rule module never imports the app's
 * `ScanReport` (`boundaries` refuses rule → app, type imports included). It
 * grows as rules migrate (testbud#390), only ever by what the loaded plugin
 * already carries, never by a field named after one rule: it carries FACTS (a
 * model a rule judges by calling core's detector), and `eslint.config.mjs`
 * lets it import types only from the model modules in `RULE_PORT_MODELS`.
 */
export interface ScanInput {
  readonly skills: readonly Held<{
    readonly name: string;
    /** Repo-relative path of the SKILL.md. */
    readonly path: string;
    /** Every bundled-resource reference in its body that is not beside it. */
    readonly resourceIssues: readonly Held<SkillResourceFinding>[];
    /** Its `allowed-tools:` entries, resolved against the harness's catalog. */
    readonly allowedTools: readonly Held<AllowedToolEntry>[];
    readonly id?: string;
    /** A header with no opening `---` line, or null. */
    readonly fenceIssue: Issue<{ readonly line: number }> | null;
    /** What the file lacks, and the harnesses that leave the skill out for it. */
    readonly leftOut: Held<{ readonly lacks: SkillLack }> | null;
  }>[];
  /** Every `@path` import a loaded instruction file names that does not resolve. */
  readonly instructionImportIssues: readonly Held<UnresolvedImport>[];
  /**
   * Every path the prose of an instruction file, skill, subagent or command
   * names that no base resolves (`deadReferences`). A thunk: the detector
   * parses every source and may walk the whole tree, so it runs only when a
   * rule that reads it is on, and at most once per scan (`./once.ts`).
   */
  readonly deadReferences: () => readonly Held<DeadReference>[];
  /**
   * The commands the code of an instruction file, skill or subagent tells the
   * agent to run, and what each directory they may run from declares (its
   * scripts, Makefile targets, project files). A thunk, like
   * `deadReferences`: it parses every source as shell.
   */
  readonly documentedCommands: () => DocumentedCommands;
  /** Every folder of skills, subagents or commands no harness of the run reads. */
  readonly unclaimedSurfaces: readonly Held<UnclaimedSurfaceFinding>[];
  /** Every hook the repository declares, whatever it runs, and whether one of its files switches it off. */
  readonly declaredHooks: readonly {
    readonly harness: { readonly name: string };
    /** Repo-relative path of the file it is declared in. */
    readonly file: string;
    readonly switched: HookSwitchState;
  }[];
  /** A full path on this machine, as the report writes a path of the repository. */
  readonly repoPath: (path: string) => string;
  /** The config files with a compiled hook line that needs this file, once each. */
  readonly configsWiring: (script: string) => readonly string[];
  /** The harnesses of the run, each with how many units it loads that could leak data. */
  readonly harnesses: NonEmpty<{
    readonly name: string;
    readonly safetyUnits: number;
  }>;
  // The shared detectors' findings, as the scan carries them, each in the
  // fields its rule reads. TODO(#390): carry the model and let the rule call
  // the detector.
  readonly agents: readonly Held<
    FindingPlace & {
      readonly name: string;
      readonly toolIssues: readonly Held<ToolNameIssue>[];
      readonly disallowedToolIssues: readonly Held<Issue>[];
      readonly mcpToolIssues: readonly Held<
        Issue<{ readonly tool: string; readonly server: string }>
      >[];
    }
  >[];
  /** The files compiled hook lines need, by their full path. */
  readonly hooks: readonly Held<{
    readonly script: string;
    readonly status: "ok" | "missing" | "not-observable";
  }>[];
  readonly staleHooks: readonly Held<{
    readonly file: string;
    readonly event: string;
    readonly command: string;
    readonly ref: string;
  }>[];
  readonly hookEventIssues: readonly Held<
    ConfigIssue<{
      readonly event: string;
      readonly suggestion: string | null;
    }>
  >[];
  readonly hookBlockFindings: readonly Held<
    ConfigIssue<{
      readonly event: string;
      readonly kind: "wrong-event" | "wrong-field";
      readonly scriptPath: string | null;
    }>
  >[];
  readonly hookMatcherFindings: readonly Held<
    Issue<{
      readonly kind: HookMatcherKind;
      readonly event: string;
      readonly matcher: string;
      readonly suggestion?: string;
      readonly at: SourceLocation;
    }>
  >[];
  readonly mcpIssues: readonly Held<
    ConfigIssue<{ readonly server?: string }>
  >[];
  readonly mcpHookIssues: readonly Held<
    ConfigIssue<{ readonly server: string | null }>
  >[];
  /** A subagent file with no `name` or no `description`. */
  readonly frontmatterIssues: readonly Held<MissingFields>[];
  readonly frontmatterValueIssues: readonly Held<
    Issue<FindingPlace & { readonly value: string }>
  >[];
  /** A SKILL.md with no `name` or no `description`. */
  readonly skillMetaIssues: readonly Held<MissingFields>[];
  readonly pluginLayoutIssues: readonly Held<
    Issue<FindingPlace & { readonly dir: string }>
  >[];
  readonly descriptionOverlaps: readonly Held<
    Issue<{
      readonly a: string;
      readonly b: string;
      readonly paths: readonly [string, string];
      readonly ids?: readonly [string | undefined, string | undefined];
    }>
  >[];
  /** Every unit whose tools can leak data, and whether its own file asks nobody. */
  readonly trifectaFindings: readonly Held<
    FindingPlace & {
      readonly name: string;
      readonly finding: Issue<{
        readonly cause: "session" | "fence" | "unit";
        readonly unasked: boolean;
        readonly edit: string;
      }>;
    }
  >[];
}

/** What a detector says, beside the fields a rule reads. */
type Issue<T = unknown> = { readonly message: string } & T;

/** An issue in the hooks or MCP config, with the file it is written in. */
type ConfigIssue<T> = Issue<T & { readonly configFile: string }>;

type MissingFields = Issue<
  FindingPlace & { readonly missing: readonly ("name" | "description")[] }
>;

/** A tool name a subagent lists that does not reach it. */
export type ToolNameIssue = Issue<{
  readonly tool: string;
  readonly verdict: TermVerdict["kind"];
  readonly suggestion: string | null;
  readonly replacedBy?: string;
}>;

/** The commands the prose tells the agent to run, and the project they run in. */
export interface DocumentedCommands {
  readonly commands: readonly Held<DocumentedCommand>[];
  readonly project: ProjectFacts;
}

/**
 * A lint rule, declared — the ESLint `meta` pattern, one module per rule.
 * Unmigrated rules are rows of this shape in `src/rules/index.ts` (no
 * `findings`); a migrated rule is `src/rules/<id>.ts` and declares how its
 * findings read.
 */
export interface RuleSpec {
  /** The rule's id: its key in `.testbudrc.json#rules` and its doc's file name. */
  readonly id: string;
  /**
   * The rule's GROUP — a key of the group record the root hands in
   * (`src/rules/groups.ts`). Membership is this field; every list of a group's
   * rules is derived from it.
   */
  readonly group: string;
  /** The decidability class → the rule's strongest possible ceiling. */
  readonly bucket: RuleBucket;
  /** The artifact surface(s) the rule reads (non-empty). */
  readonly surface: readonly RuleSurface[];
  /** Where the rule sits by default today (≤ the bucket's ceiling). */
  readonly defaultSeverity: RuleDefaultSeverity;
  /** One-line "what it checks" (tracks the docs matrix row). */
  readonly summary: string;
  /** The shared pure detector function (one-detector-no-drift traceability). */
  readonly detector: string;
  /**
   * The upstream construct that makes this SAME defect impossible for authors
   * who route through it — a TYPE (structural-closed) or a COMPILE cross-ref.
   */
  readonly upstreamPrevention?: string;
  /** What fixes a finding. */
  readonly cure: RuleCure;
  /**
   * The schema of the rule's options, when it takes any: the config then
   * accepts `["warn" | "error", options]` beside a bare severity.
   */
  readonly options?: z.ZodType;
  /**
   * What the rule's findings may cost: the keys of the price table it may put
   * on one, or `"free"`. Required, so a rule never costs nothing by accident.
   * A rule whose group is not graded is always free (`src/rules/index.ts`
   * holds both, and that every key exists, by type).
   */
  readonly prices: "free" | NonEmpty<string>;
  /**
   * A migrated rule's findings, read off the scan (`ScanInput`) and phrased
   * the way every surface prints them. `applyRules` calls it for a rule that is
   * on; `lint` counts what it returns at each finding's own severity. A price
   * on a finding is what the grade charges: nothing else can cost a point.
   */
  readonly findings?: (scan: ScanInput) => readonly AnyFinding[];
  /**
   * For a price that depends on how much was looked at (`Price.total`): the
   * findings to charge, of those the rule fires on, and how many units they
   * are out of. Runs after `overrides`, so what is off is never counted;
   * `costOf` is what the table charges, for a rule that picks the worst case.
   */
  readonly assess?: (
    found: readonly AnyFinding[],
    scan: ScanInput,
    costOf: ClassCost,
  ) => {
    readonly findings: readonly AnyFinding[];
    readonly assessed: number;
  };
  /** The one line for all its findings that are {@link Finding.inherited}. */
  readonly inherited?: (found: NonEmpty<AnyFinding>) => string;
  /**
   * For a rule not yet migrated to a module: the scan field its findings sit
   * in, so `applyRules` can blank them when the rule is off. Only a field that
   * is shown and never scored is declared (see `./apply-rules.ts`).
   */
  readonly legacy?: { readonly scanField: string };
  /**
   * The scan fields a report shows beside this rule's findings, cut to the
   * paths it fires at. Never for the grade, which reads findings alone.
   */
  readonly shown?: (
    scan: ScanInput,
    firesAt: (path: string) => boolean,
  ) => Readonly<Partial<ScanInput>>;
  /**
   * The rule tells the reader something testbud cannot judge: its findings are
   * printed with `⚠` and never counted as a structural issue. `lint` is not
   * affected, the rule's severity decides there.
   */
  readonly advisory?: true;
}

/**
 * A rule GROUP — keyed by confidence, so membership says how far a rule may be
 * trusted. The concrete record is outer-layer data (`src/rules/groups.ts`);
 * core reads only these fields.
 */
export interface RuleGroupSpec {
  /**
   * Whether the group's findings may move the audit score. An ungraded group's
   * findings are shown apart and never summed.
   */
  readonly graded: boolean;
  /** How a report heads the group's block. */
  readonly label: string;
  /** One line under the label, when the label alone does not say enough. */
  readonly blurb?: string;
  /**
   * The preset that turns the group up, and the severity it sets. A preset is
   * a name `.testbudrc.json#extends` and `--preset=` accept.
   */
  readonly preset?: {
    readonly name: `${string}:${string}`;
    readonly severity: "error" | "warn";
  };
  /**
   * What `testbud init` does with the group: `"extends"` — writes its preset
   * into `extends` (the group a fresh repo gates on); `"--strict"` — writes its
   * rules at `error` only under that flag. Absent: `init` writes nothing.
   */
  readonly init?: "extends" | "--strict";
}

/** A group record, as the root hands it in. */
export type RuleGroups = Readonly<Record<string, RuleGroupSpec>>;

/** The prices a rule declares; `never` for a free one. */
type DeclaredPrice<S extends RuleSpec> =
  S["prices"] extends readonly (infer P)[] ? P & string : never;

/** What a rule may return: findings with no price it did not declare. */
interface DeclaredFindings<S extends RuleSpec> {
  readonly findings?: (scan: ScanInput) => readonly Finding<DeclaredPrice<S>>[];
}

/**
 * Declare a rule, keeping its literal types (the id, the options schema) so the
 * set's precise config type can be derived from it. A finding with a price the
 * rule does not declare does not compile.
 */
export function defineRule<const S extends RuleSpec>(
  spec: S & DeclaredFindings<S>,
): S {
  return spec;
}

/** A rule set as the root hands it to core: the rules, their groups, the prices. */
export interface RuleSet {
  readonly rules: readonly RuleSpec[];
  readonly groups: RuleGroups;
  readonly prices: PriceTable;
}

/** The ids of a rule set, as a union. */
export type RuleIdOf<R extends readonly RuleSpec[]> = R[number]["id"];

/** A rule's shipped default, as the config spells it (`false` for off). */
export function configDefault(rule: RuleSpec): "warn" | "error" | false {
  return rule.defaultSeverity === "off" ? false : rule.defaultSeverity;
}

/** Every rule's shipped default, keyed by id. */
export function defaultSeverities(
  rules: readonly RuleSpec[],
): Readonly<Record<string, "warn" | "error" | false>> {
  return Object.fromEntries(rules.map((r) => [r.id, configDefault(r)]));
}

/**
 * What `testbud init` writes, derived from the groups' `init` fields — so
 * `init` follows the group record instead of carrying its own lists.
 */
export interface InitPolicy {
  /** The preset `init` writes into `extends`. */
  readonly preset: string;
  /** Every preset name, so `init` can read an existing `extends`. */
  readonly presets: readonly string[];
  /**
   * The rules that preset RAISES (its rules whose default is not already the
   * preset's severity) — what `--warn-only` writes at `warn` instead.
   */
  readonly presetRules: readonly string[];
  /**
   * The rules `init --strict` writes at `error`: the `--strict` groups' rules
   * that are ON by default. An opt-in rule (off by default, e.g. one that does
   * nothing without its options) stays opt-in.
   */
  readonly strictRules: readonly string[];
}

/** {@link InitPolicy} from a rule set and its groups. */
export function initPolicyOf(
  rules: readonly RuleSpec[],
  groups: RuleGroups,
): InitPolicy {
  const extended = Object.values(groups).find((g) => g.init === "extends");
  const inGroup = (init: RuleGroupSpec["init"]) =>
    rules.filter((r) => groups[r.group]?.init === init);
  return {
    preset: extended?.preset?.name ?? "",
    presets: Object.values(groups).flatMap((g) =>
      g.preset ? [g.preset.name] : [],
    ),
    presetRules: inGroup("extends")
      .filter((r) => r.defaultSeverity !== extended?.preset?.severity)
      .map((r) => r.id),
    strictRules: inGroup("--strict")
      .filter((r) => r.defaultSeverity !== "off")
      .map((r) => r.id),
  };
}
