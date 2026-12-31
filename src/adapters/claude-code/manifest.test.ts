/**
 * What the reader says of a manifest: the clause a person reads. Which manifests
 * are refused is held to the program in `./manifest-forms.real-agent.test.ts`.
 */
import { expect, it } from "vitest";

import { claudeCodeManifest } from "./manifest.js";

const named = (more: object): string => JSON.stringify({ name: "p", ...more });

it("reads one that begins with a byte-order mark", () => {
  // Guards (P0): a file an editor saved with a mark, called no JSON.
  expect(claudeCodeManifest(`\uFEFF${named({})}`)).toEqual({
    kind: "read",
    manifest: { name: "p" },
  });
});

it.each([
  ["{", "it is not a JSON object"],
  ["{}", 'its "name" is not there'],
  [
    named({ skills: ["./a", "b"] }),
    'its "skills" names "b", which does not start with ./',
  ],
  [
    named({ agents: "./a" }),
    'its "agents" names "./a", which does not end in .md',
  ],
  [
    named({ mcpServers: { db: {} } }),
    'its "mcpServers" has "db", which has no command',
  ],
])("says what is wrong in %s", (text, why) => {
  expect(claudeCodeManifest(text)).toEqual({ kind: "refused", why });
});
