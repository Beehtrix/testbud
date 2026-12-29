/**
 * What stands for a file of an eval's code in its lock, and when the eval file
 * reads as unchanged though a hook of it was added or removed. The texts that
 * are hashed come from `./eval-hook-cut.ts`; `./eval-tracked.ts` compares.
 */

/** What stands for a file's bytes in a lock. */
export interface FileHash {
  readonly hash: string;
  /** On the eval file alone: its hash as if its hooks had never been written. */
  readonly hookless?: string;
}

/**
 * Whether `now` is the `recorded` file, or differs from it only by hooks. A
 * recorded file with no `hookless` had no hook, or an earlier testbud recorded
 * it: its `hash` is it then.
 */
export const sameButForHooks = (now: FileHash, recorded: FileHash): boolean =>
  now.hash === recorded.hash ||
  now.hookless === (recorded.hookless ?? recorded.hash);
