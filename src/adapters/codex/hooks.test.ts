/**
 * What testbud says of a `hooks/hooks.json` that Codex leaves. Which files it
 * reads is held to the program in `./hook-loading.real-agent.test.ts`.
 */
import { expect, it } from "vitest";

import { mapView } from "../../core/map-view.js";
import { hookBlocksOf } from "../../hook-blocks.js";
import { STANDARD_HOOKS } from "./hooks.js";
import { codexLayout } from "./layout.js";
import { MANIFEST } from "./manifest.js";

const HOOKS = JSON.stringify({ hooks: { Stop: [] } });

const read = (more: Readonly<Record<string, string>>) => {
  const { loaded, notLoaded } = hookBlocksOf(
    mapView({ [STANDARD_HOOKS]: HOOKS, ...more }, "/r"),
    { layout: codexLayout },
  );
  return {
    loaded: loaded.map(({ file }) => file),
    left: notLoaded.map(({ why }) => why),
  };
};
const manifest = (more: object) => ({
  [MANIFEST]: JSON.stringify({ name: "p", ...more }),
});

it("is left in a repository that is no plugin", () => {
  // Guards (P0): a fault charged in a file Codex never opens.
  expect(read({})).toEqual({
    loaded: [],
    left: [
      "Codex reads hooks/hooks.json only in a plugin, and this repository is none: register the hooks in .codex/hooks.json, or add .codex-plugin/plugin.json",
    ],
  });
});

it("is read in a plugin, and left where the manifest names other hooks", () => {
  expect(read(manifest({}))).toEqual({ loaded: [STANDARD_HOOKS], left: [] });
  expect(read({ ...manifest({ hooks: "./x.json" }), "x.json": HOOKS })).toEqual(
    {
      loaded: ["x.json"],
      left: [
        'the "hooks" of .codex-plugin/plugin.json is read in its place: name ./hooks/hooks.json there too',
      ],
    },
  );
});

it.each(["./hooks/hooks.json", "./hooks/./hooks.json", "./hooks//hooks.json"])(
  "is read once where the manifest names it %s",
  (hooks) => {
    // Guards (P0): hooks that run, gone from the audit by a spelling.
    expect(read(manifest({ hooks }))).toEqual({
      loaded: [STANDARD_HOOKS],
      left: [],
    });
  },
);

it("is left, with the reason, in a plugin Codex refuses", () => {
  expect(read(manifest({ version: 3 })).left).toHaveLength(1);
});
