/**
 * What is wrong with an adapter's reader of a hook's answers
 * (`HookProtocol.experimental_answerEffect`). Whether it is RIGHT takes the
 * real program; these are the three things that need no run: it reads any
 * output, silence is not an answer, and the harness's own blocking exit code
 * stops something somewhere. For the conformance kit.
 */
import type { HarnessDialect } from "./dialect.js";
import type { HookAnswer, HookAnswerReader } from "./hook-answer-effect.js";
import type { HookProtocol } from "./hook-protocol.js";

/** What a hook may print, broken output included. */
const OUTPUTS: readonly string[] = [
  "",
  "text",
  '{"a":',
  "[1]",
  "null",
  '{"decision":null,"hookSpecificOutput":7}',
];

/** What `read` makes of `answer`, or `throws`. */
function kindOf(read: HookAnswerReader, answer: Readonly<HookAnswer>): string {
  try {
    return read(answer).kind;
  } catch {
    return "throws";
  }
}

const WRONG = {
  throws: "throws: a hook may print anything",
  hears: "reads an answer into a hook that said nothing",
  stopsNothing:
    "stops nothing on any event at blockExitCode with a message on stderr: measure one event, or leave the reader out",
} as const;

const problemIf = (is: boolean, what: string): readonly string[] =>
  is ? [`hookProtocol.experimental_answerEffect ${what}`] : [];

export function answerReaderProblems(
  { hookEvents }: Pick<HarnessDialect, "hookEvents">,
  {
    blockExitCode,
    experimental_answerEffect: read,
  }: Pick<HookProtocol, "blockExitCode" | "experimental_answerEffect">,
): readonly string[] {
  if (read === undefined) return [];
  const kinds = (answer: Readonly<Omit<HookAnswer, "event">>) =>
    hookEvents.map((event) => kindOf(read, { event, ...answer }));
  const printed = OUTPUTS.flatMap((stdout) => [
    ...kinds({ exitCode: 0, stdout, stderr: "" }),
    ...kinds({ exitCode: blockExitCode, stdout, stderr: "" }),
  ]);
  const silent = kinds({ exitCode: 0, stdout: "", stderr: "" });
  const blocks = kinds({ exitCode: blockExitCode, stdout: "", stderr: "no" });
  return [
    ...problemIf(printed.includes("throws"), WRONG.throws),
    ...problemIf(
      silent.some((k) => k !== "nothing" && k !== "unknown"),
      WRONG.hears,
    ),
    ...problemIf(!blocks.includes("stopped"), WRONG.stopsNothing),
  ];
}
