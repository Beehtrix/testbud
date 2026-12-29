/** Reading a {@link HookEffect}, for testbud's own code. */
import { futureArm, type Known } from "./future.js";
import type { HookEffect } from "./hook-answer-effect.js";

/** An effect as this release knows it, for testbud's own switches. */
export const knownEffect = (effect: HookEffect): Known<HookEffect> =>
  effect.kind === "~future" ? futureArm(effect) : effect;

/** Why the action went ahead although the hook answered, when it did. */
export const whyIgnored = (effect: HookEffect): string | undefined =>
  effect.kind === "ignored" || effect.kind === "turn-ended"
    ? effect.why
    : undefined;
