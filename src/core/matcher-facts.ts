/**
 * What an adapter says about its harness's hook matchers
 * (`HarnessDialect.experimental_hookMatcherSubjects`): what each event's matcher
 * is compared with, and how a matcher on tool names is read. Types only, so the
 * kit exports them without loading a check; `./matcher-subjects.ts` judges a
 * table and `./matcher-language.ts` reads a matcher by it.
 */

/**
 * What one event's matcher selects: the tool a call names, or one of a closed
 * list of sources the harness reports for that event.
 *
 * @beta
 */
export type HookMatcherSubject =
  | { readonly kind: "tool-name" }
  | { readonly kind: "source"; readonly values: readonly string[] };

/**
 * How the harness spells tool names and reads a matcher on them. Every field is
 * a fact about the harness's own code, so measure it: on 2026-12-27 five agents
 * read one and the same matcher in four ways (testbud#1540).
 *
 * @beta
 */
export interface HookToolNames {
  /**
   * Every character a tool name can hold in a hook event, spelled out, MCP
   * tools included: probe an MCP tool named with a dot, a colon, a slash and a
   * space. One character too few would call a working matcher dead, so a
   * harness that hands MCP names over unchanged (`MCP:<any name>`) leaves
   * `toolNames` out.
   */
  readonly chars: string;
  /**
   * How a matcher without regex syntax is read when that is a list of exact
   * names; null when it is compiled as a regex like any other, so that a part
   * of a tool's name selects it.
   */
  readonly nameList: {
    /** What splits the names, e.g. `["|"]`. */
    readonly separators: readonly string[];
    /** Whether spaces around a name are dropped. */
    readonly ignoresSpaces: boolean;
  } | null;
  /** The regex dialect a matcher is compiled with. */
  readonly regex: "javascript" | "rust";
  /** Whether spaces around the whole matcher are dropped before it is read. */
  readonly trimsMatcher: boolean;
  /**
   * The built-in tools as a hook sees them, when that is not what the model
   * calls them (`HarnessDialect.builtinAgentTools`).
   */
  readonly builtin?: readonly string[];
  /**
   * The hook's own field that takes a permission rule (`Tool(pattern)`), where
   * a rule written as a matcher belongs. Absent: the harness has none.
   */
  readonly ruleField?: string;
}

/**
 * The events whose matcher subject is recorded, with the vendor artifact the
 * table was read from.
 *
 * @beta
 */
export interface HookMatcherSubjects {
  /** Each judged event and what its matcher selects; an event left out is not judged. */
  readonly events: Readonly<Record<string, HookMatcherSubject>>;
  /** How a tool-name matcher is read. Absent: no matcher is called unmatchable. */
  readonly toolNames?: HookToolNames;
  /** e.g. `"code.claude.com/docs/en/hooks § Matcher patterns, read 2026-12-09"`. */
  readonly capturedFrom: string;
}
