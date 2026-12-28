import type { ReactNode } from "react";
import {
  CodeFold,
  RunCode,
  RunOutput,
  type Run,
} from "@/components/RunExample";

/**
 * The body of the Tests section: up to three things the tier
 * checks, then one example's real output with its code behind a tap, and the section's link.
 * Wide: the list on the left, the example beside it. Phone: one column.
 */
export function TierBody({
  checks,
  caption,
  run,
  link,
}: {
  /** At most three: the full list lives in the docs. */
  checks: readonly [string, string?, string?];
  caption: string;
  run: Run;
  link: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 min-[1000px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] min-[1000px]:gap-16">
      <div className="min-w-0">
        <p className="mb-3 text-sm text-muted-foreground">
          Some of what it checks
        </p>
        <ul className="text-[15px]">
          {checks
            .filter((c): c is string => c !== undefined)
            .map((c) => (
              <li
                key={c}
                className="border-t border-black/10 py-2.5 last:border-b"
              >
                {c}
              </li>
            ))}
        </ul>
      </div>
      <div className="min-w-0">
        <p className="mb-3 text-sm text-muted-foreground">{caption}</p>
        <RunOutput run={run} />
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
          <CodeFold label="Show the test">
            <RunCode run={run} />
          </CodeFold>
          {link}
        </div>
      </div>
    </div>
  );
}
