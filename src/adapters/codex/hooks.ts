/**
 * Which hooks an installed Codex plugin brings (0.153.0 and 0.180.0, held by
 * `./hook-loading.real-agent.test.ts`): those its manifest's `hooks` names, in
 * place of `hooks/hooks.json`; that file where `hooks` names none Codex can use.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import { posix } from "node:path";

import type { LoadAnswer, LoadInput } from "../../entries/harness/kit.js";
import { codexManifest, MANIFEST } from "./manifest.js";

/** The file of hooks a plugin has without naming it. */
export const STANDARD_HOOKS = "hooks/hooks.json";

/** The manifest's own `hooks`, as Codex takes it: `undefined` when it cannot use it. */
function namedHooks(written: string): unknown {
  const read = codexManifest(written);
  return read.kind === "read" ? read.manifest["hooks"] : undefined;
}

/** Whether `hooks` names the standard file itself, however it is spelled. */
const namesStandard = (hooks: unknown): boolean =>
  Array.isArray(hooks) &&
  hooks.some(
    (hook) =>
      typeof hook === "string" && posix.normalize(hook) === STANDARD_HOOKS,
  );

/** Why Codex leaves the standard file; `null` when it reads it. */
function whyLeft(manifest: string | null): string | null {
  if (manifest === null)
    return `Codex reads ${STANDARD_HOOKS} only in a plugin, and this repository is none: register the hooks in .codex/hooks.json, or add ${MANIFEST}`;
  const named = namedHooks(manifest);
  return named === undefined || namesStandard(named)
    ? null
    : `the "hooks" of ${MANIFEST} is read in its place: name ./${STANDARD_HOOKS} there too`;
}

/** `answer` with the plugin's hooks as Codex has them. */
export function withCodexHooks(
  { repo, listed }: LoadInput,
  answer: LoadAnswer,
): LoadAnswer {
  const { plugin, notLoaded } = answer;
  const isListed = listed.plugin?.hooks.some((h) => h.file === STANDARD_HOOKS);
  const why = isListed === true ? whyLeft(repo.read(MANIFEST)) : null;
  if (why === null) return answer;
  const hooks = plugin?.hooks.filter((h) => h.file !== STANDARD_HOOKS) ?? [];
  return {
    ...answer,
    ...(plugin && { plugin: { ...plugin, hooks } }),
    notLoaded: [
      ...notLoaded,
      { surface: "hook", entry: { path: STANDARD_HOOKS }, why },
    ],
  };
}
