/**
 * Whether an eval's runs bill an API key, and saying so before the first one
 * starts: a note after the runs comes when the money is already spent.
 */
import type { HarnessAdapter } from "./core/adapter.js";
import type { KitEnv } from "./core/eval-kit/engine.js";
import { meteredAhead, type Billing } from "./eval-cost.js";
import { logLine } from "./eval-notices.js";
import type { EvalContext } from "./eval-process.js";

type Gate = NonNullable<KitEnv["gate"]>;

/** The key variable the runs bill per token: set here, and among the variables the harness hands its runs (`keep`). */
export const billedKey = (
  { keyVar }: Billing,
  keep: readonly string[] = [],
): string | undefined =>
  keyVar !== null && keep.includes(keyVar) ? keyVar : undefined;

/** `w.gate`, which also names the key `adapter`'s runs are about to bill once it lets them start. */
export const billedGate =
  (
    w: Pick<EvalContext, "notify" | "proc"> & { readonly gate?: Gate },
    adapter: HarnessAdapter,
    maxCostUsd: number | undefined,
  ): Gate =>
  async () => {
    const held = await w.gate?.();
    const key = billedKey(w.proc.billing, adapter.runtime?.runEnv?.keep);
    if (held === undefined && key !== undefined)
      w.notify(logLine(meteredAhead(key, maxCostUsd)));
    return held;
  };
