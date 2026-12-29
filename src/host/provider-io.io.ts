/**
 * What a hook's declared facts are read with on this machine: the shell for a
 * command the hook's author wrote, and git for the built-in repository facts
 * (`src/core/hook-providers.ts` decides when either runs). A hook that declares
 * no fact never loads this.
 */
import { execSync } from "node:child_process";

import type { ProviderIO, RepoFacts } from "../core/hook-providers.js";
import { isDirty } from "./git-submodules.io.js";
import { git, inherited, type GitCall } from "./git.io.js";

/** The git facts of the repository at `cwd`; each git process is killed after `timeout` ms. */
export function repoFacts(cwd: string, timeout: number): RepoFacts {
  const call: GitCall = { ...inherited(cwd), timeout };
  const said = (out: Buffer): string => out.toString("utf-8").trim();
  return {
    branch: () => said(git(call, ["branch", "--show-current"])),
    isDirty: () => isDirty(call),
    root: () => said(git(call, ["rev-parse", "--show-toplevel"])),
  };
}

/** The commands and git facts of the current directory, each killed after `timeout` ms. */
export const providerCommands = (
  timeout: number,
): Readonly<Pick<ProviderIO, "exec" | "repo">> => ({
  exec: (command) =>
    execSync(command, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout,
    }),
  repo: repoFacts(process.cwd(), timeout),
});
