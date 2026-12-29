/**
 * What a hook's answer DOES: the one question `runHook`, the traces of a real
 * run, the audit and the safety battery ask.
 *
 * Only the harness knows. Each adapter answers with one function on its
 * protocol (`HookProtocol.experimental_answerEffect`), held to the real program
 * by a test, and every reader takes that answer. A reader that decided for
 * itself from a list of words called dead guards working (testbud#1645): the
 * word was right and the harness still dropped the answer around it.
 */

/**
 * What a finished hook left for the harness to read.
 *
 * @public
 */
export interface HookAnswer {
  /** The event the hook ran on, as the harness names it. */
  readonly event: string;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * What the harness does with a {@link HookAnswer}. Read `kind`. A minor release
 * may add a kind, which `"~future"` stands for: keep a `default`.
 *
 * @public
 */
export type HookEffect =
  /**
   * What the hook guards did not happen: the tool call, the prompt, or the
   * agent stopping. `note` names a version of the harness that acts otherwise.
   */
  | {
      readonly kind: "stopped";
      readonly endsTurn: boolean;
      readonly note?: string;
    }
  /** The action had already happened. The agent was given the answer. */
  | {
      readonly kind: "acted-on";
      readonly endsTurn: boolean;
      readonly note?: string;
    }
  /** The action went ahead, and the agent ended its turn after it. */
  | { readonly kind: "turn-ended"; readonly why: string }
  /** The hook put the decision off: it asked for a person, or deferred. */
  | { readonly kind: "asked" }
  /**
   * The hook said something the harness drops, so the action went ahead.
   * `dropped` says how much: the whole answer, with any context in it, or its
   * decision alone.
   */
  | {
      readonly kind: "ignored";
      readonly dropped: "answer" | "decision";
      readonly why: string;
    }
  /** The hook asked for nothing. */
  | { readonly kind: "nothing" }
  /** Nobody has measured what the harness does with this one. */
  | { readonly kind: "unknown"; readonly why: string }
  | { readonly kind: "~future"; readonly "~unconstructible": never };

/**
 * How a harness reads a hook's answer. Pure.
 *
 * @public
 */
export type HookAnswerReader = (answer: Readonly<HookAnswer>) => HookEffect;
