import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { CodeBlock } from "@/components/CodeBlock";
import { Term } from "@/components/Term";

/** A file, the command that runs it, and what the command printed. */
export interface Run {
  readonly code: string;
  readonly cmd: string;
  /** Real output: derived from the source's printers or a committed lock. */
  readonly output: string;
}

/** The tokens the CLI paints in a terminal, in the same tones. */
const TONE: Readonly<Record<string, string>> = {
  BETTER: "t-ok",
  "✓": "t-ok",
  WORSE: "t-bad",
  "✗": "t-bad",
  "NO SIGNAL": "t-warn",
  "⚠": "t-warn",
};
const TONED = /(BETTER|WORSE|NO SIGNAL|✓|✗|⚠)/;

function Toned({ line }: { line: string }) {
  return line.split(TONED).map((part, i) =>
    TONE[part] === undefined ? (
      part
    ) : (
      <span key={i} className={TONE[part]}>
        {part}
      </span>
    ),
  );
}

/**
 * Command output, one block per line. A line too long for the card wraps with
 * a hanging indent of 8 columns, the width of a trigger-rate row's rate
 * (`  0.00  `), so a wrapped row stays under its own text instead of starting
 * again at the left edge.
 */
function Output({ text }: { text: string }) {
  return (
    <div className="mt-1 text-[12px]">
      {text.split("\n").map((line, n) => (
        <pre key={n} className="pl-[8ch] -indent-[8ch] whitespace-pre-wrap">
          {line ? <Toned line={line} /> : " "}
        </pre>
      ))}
    </div>
  );
}

/** The command and what it printed, without the file it ran. */
export function RunOutput({ run }: { run: Run }) {
  return (
    <Term>
      <pre>
        <span className="t-mut">$</span> {run.cmd}
      </pre>
      <Output text={run.output} />
    </Term>
  );
}

/** One line that opens the code: the section shows the result, a tap shows how. */
export function CodeFold({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <details className="group open:w-full">
      <summary className="inline-flex items-center gap-1.5 text-[15px] font-medium">
        <ChevronRight
          aria-hidden
          className="h-4 w-4 transition-transform group-open:rotate-90"
        />
        {label}
      </summary>
      <div className="mt-4 max-w-[760px]">{children}</div>
    </details>
  );
}

/** The file a run's command ran, without what it printed. */
export function RunCode({ run }: { run: Run }) {
  return (
    <Term title={run.cmd.split(" ").at(-1)} copyText={run.code}>
      <Code code={run.code} />
    </Term>
  );
}

function Code({ code }: { code: string }) {
  return (
    <CodeBlock
      code={code.trim()}
      language="typescript"
      className="rounded-none border-0 bg-transparent! p-0! text-[12px]"
    />
  );
}

/** The shared dark terminal card holding one runnable example and its output. */
export function RunExample({ run }: { run: Run }) {
  return (
    <Term title={run.cmd.split(" ").at(-1)} copyText={run.code}>
      <Code code={run.code} />
      <pre className="mt-5">
        <span className="t-mut">$</span> {run.cmd}
      </pre>
      <Output text={run.output} />
    </Term>
  );
}
