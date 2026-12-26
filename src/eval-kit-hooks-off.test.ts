/**
 * A project that turns every hook off, in an eval with `interceptTools`
 * (`./eval-kit-hooks-off.ts`): refused when the port begins, naming the file,
 * wherever the project comes from; no run starts, no model.
 */
import { afterEach, expect, it } from "vitest";

import type { HarnessAdapter } from "./core/adapter.js";
import type { RunRequest } from "./core/eval-kit/run.js";
import { settingsByPrecedence } from "./core/layout-lists.js";
import { liveOf, portOf, silent } from "./eval-kit-live.test-support.js";
import { committedRepo } from "./eval-kit-workspace.test-support.js";
import { evalKitMachine } from "./host/eval-kit-machine.io.js";
import { kitWorkspaceHost } from "./host/kit-workspace.io.js";
import { sharedSuite } from "./testing/harnesses.test-support.js";

const drops: (() => void)[] = [];
afterEach(() => {
  drops.splice(0).forEach((drop) => {
    drop();
  });
});

type Files = Readonly<Record<string, string>>;

/** A repository whose commit holds `files`; removed after the test. */
function repository(files: Files): string {
  const { dir, drop } = committedRepo(files);
  drops.push(drop);
  return dir;
}

/** Every place a run's project comes from. */
const PLACES: readonly (readonly [
  string,
  (files: Files) => Partial<RunRequest>,
])[] = [
  ["project.files", (files) => ({ project: { files } })],
  ["project.dir", (files) => ({ project: { dir: repository(files) } })],
  [
    "experimental_workspace",
    (files) => ({ experimental_workspace: { dir: repository(files) } }),
  ],
];

/** Begin an eval of one request over `from`, with or without a denied tool. */
async function begin(
  adapter: HarnessAdapter,
  from: Partial<RunRequest>,
  denies = true,
): Promise<void> {
  const port = await portOf(adapter, silent, {
    settingsFiles: settingsByPrecedence(adapter.layout),
    machine: { ...evalKitMachine, workspace: kitWorkspaceHost },
  });
  const interceptTools = [{ tool: "Bash" }];
  await port.begin?.(1, [
    { prompt: "p", ...from, ...(denies ? { interceptTools } : {}) },
  ]);
}

sharedSuite("interceptTools over a project that turns hooks off", (adapter) => {
  /** The setting that turns hooks off, and the settings files; none where no hook denies. */
  const facts = async () => {
    const how = (await liveOf(adapter)).runDefaults
      ?.experimental_interceptTools;
    const key = how?.kind === "settings-hook" ? how.hooksOff[0] : undefined;
    const paths = settingsByPrecedence(adapter.layout).map((f) => f.path);
    return key === undefined ? undefined : { key, paths };
  };

  it.each(PLACES)("refuses it from %s, naming the file", async (_, from) => {
    const f = await facts();
    if (f === undefined) return;
    for (const path of f.paths) {
      const off = from({ [path]: JSON.stringify({ [f.key]: true }) });
      // Guards (#1367): the deny hook would run in a setup the project never has.
      await expect(begin(adapter, off)).rejects.toThrow(
        `${path} sets ${f.key}: true`,
      );
      // Guards: nothing is refused in an eval that denies no tool.
      await expect(begin(adapter, off, false)).resolves.toBeUndefined();
    }
  });

  it("reads the files as the harness does: the first that names the setting decides", async () => {
    const f = await facts();
    const [first, last] = [f?.paths[0], f?.paths.at(-1)];
    if (f === undefined || first === undefined || last === undefined) return;
    const says = (value: unknown) => JSON.stringify({ [f.key]: value });
    const over = {
      project: { files: { [first]: says(false), [last]: says(true) } },
    };
    // Guards: a project whose own file turns hooks back on is not refused.
    await expect(begin(adapter, over)).resolves.toBeUndefined();
    const broken = { [first]: "{", [last]: "[]" };
    await expect(
      begin(adapter, { project: { files: broken } }),
    ).resolves.toBeUndefined();
  });
});
