/**
 * What the reader says of a manifest: the clause a person reads. Which manifests
 * are refused is held to the program in `./manifest-forms.real-agent.test.ts`.
 */
import { expect, it } from "vitest";

import { codexManifest } from "./manifest.js";

const named = (more: object): string => JSON.stringify({ name: "p", ...more });

it.each([
  ["{", "it is not a JSON object"],
  [
    '{"name":"a b"}',
    'its "name" is "a b": only letters, digits, ., _ and - may be in it',
  ],
  [
    named({ version: "1 0" }),
    'its "version" is "1 0": only letters, digits, ., +, _ and - may be in it',
  ],
  [named({ version: 3 }), 'its "version" is not a string'],
  [named({ keywords: "x" }), 'its "keywords" is not a list of strings'],
  [named({ interface: { logo: 3 } }), 'its "interface.logo" is not a string'],
])("says what is wrong in %s", (text, why) => {
  expect(codexManifest(text)).toEqual({ kind: "refused", why });
});

it("drops the paths Codex ignores, and a skills with no other", () => {
  // Guards (P0): the plugin's own skills/ unread because of a path nobody follows.
  expect(codexManifest(named({ skills: "skills" }))).toEqual({
    kind: "read",
    manifest: { name: "p" },
  });
  expect(codexManifest(named({ skills: ["./a", "../b"] }))).toEqual({
    kind: "read",
    manifest: { name: "p", skills: ["./a"] },
  });
});

it.each([
  ["./h.json", ["./h.json"]],
  [["./a.json", "../b.json"], ["./a.json"]],
  [{ hooks: { Stop: [] } }, [{ Stop: [] }]],
  [{}, [{}]],
])("takes hooks as Codex does: %j", (hooks, taken) => {
  expect(codexManifest(named({ hooks }))).toEqual({
    kind: "read",
    manifest: { name: "p", hooks: taken },
  });
});

it.each(["h.json", [], 3, { Stop: [] }, { hooks: 3 }, ["./a.json", {}]])(
  "drops the hooks Codex ignores: %j",
  (hooks) => {
    // Guards (P0): the plugin's own hooks/hooks.json unread because of them.
    expect(codexManifest(named({ hooks }))).toEqual({
      kind: "read",
      manifest: { name: "p" },
    });
  },
);
