/**
 * `.claude/rules/**` — the path-scoped instruction layer (#175.3).
 *
 * Claude Code loads these as project instructions, scoped by a `paths:`
 * frontmatter key, and teams put their hardest policies there. No `PluginLayout`
 * named the directory, so the loader never read it and every text check —
 * `frontmatter-valid`, the rule map — silently saw nothing. An adopter reported
 * five such files arriving in a session labelled "project instructions" while
 * `testbud lint` did not mention them at all.
 *
 * The additive promise is tested as hard as the feature: a layout without
 * `rules` must behave EXACTLY as before, and rules must not start counting as
 * a loadable machine (they are instructions, not an invocable surface).
 */
import { mapView } from "./core/map-view.js";
import type { LoadedEntry } from "./plugin-loader.js";
import { loadedFiles, readSurfaces } from "./read-surfaces.js";
import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadForScan, loadPlugin } from "./plugin-loader.js";
import { claudeCodeLayout } from "./adapters/claude-code/layout.js";
import {
  malformedFrontmatterFor,
  type HarnessFrontmatterDialect,
} from "./scan-core.js";
import { makeTmpDir, cleanupTmpDir } from "./core/test-utils.js";
import { thirdHarness } from "./third-harness.test-support.js";
import { diskView } from "./host/disk-view.io.js";

/**
 * A rule file's frontmatter is judged strictly whatever a harness's dialect
 * forgives in a skill or agent, so these cases name no harness's leniency.
 */
const ANY_HARNESS: HarnessFrontmatterDialect = { name: "any harness" };

const BROKEN_RULE = `---
paths: ["src/**"]
description: broken: colon here
---

Never force-push.
`;

function withRules(build: (dir: string) => void): string {
  const dir = makeTmpDir();
  build(dir);
  return dir;
}

function skillAt(dir: string, base: string, name: string): void {
  mkdirSync(join(dir, base, "skills", name), { recursive: true });
  writeFileSync(
    join(dir, base, "skills", name, "SKILL.md"),
    `---\nname: ${name}\ndescription: Does the ${name} thing.\n---\n\nBody.\n`,
  );
}

/** What the loader takes for a skill, an agent, a command or a rule in `dir`. */
const entriesIn = (
  dir: string,
  layout = claudeCodeLayout,
): readonly LoadedEntry[] => loadForScan(diskView(dir), layout).entries;

/** `frontmatter-valid`'s detector over a loaded folder, as the scan calls it. */
const malformedIn = (entries: readonly LoadedEntry[]) => {
  const { skill, agent } = readSurfaces(loadedFiles(entries, "/r"), {
    view: mapView({}, "/r"),
    layout: thirdHarness.layout,
    roots: [],
    dialect: {},
  });
  const rules = Object.fromEntries(
    entries.filter((e) => e.surface === "rule").map((e) => [e.key, e.text]),
  );
  return malformedFrontmatterFor([...skill, ...agent], rules, ANY_HARNESS);
};

test("a rules file under .claude/ is loaded", () => {
  const dir = withRules((d) => {
    skillAt(d, ".claude", "demo");
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "git.md"), BROKEN_RULE);
  });
  try {
    const files = Object.keys(
      loadPlugin(diskView(dir), claudeCodeLayout).files,
    );
    assert.ok(files.includes(".claude/rules/git.md"));
  } finally {
    cleanupTmpDir(dir);
  }
});

test("rules load even when the SKILLS live at the repo root", () => {
  // The shape that broke the first implementation: rules are not tied to where
  // the invocable surfaces live, so keying them off the resolved scopes read the
  // wrong directory and found nothing.
  const dir = withRules((d) => {
    skillAt(d, "", "demo");
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "git.md"), BROKEN_RULE);
  });
  try {
    const files = Object.keys(
      loadPlugin(diskView(dir), claudeCodeLayout).files,
    );
    assert.ok(
      files.includes(".claude/rules/git.md"),
      "a published-plugin layout still keeps its rules under .claude/",
    );
  } finally {
    cleanupTmpDir(dir);
  }
});

test("frontmatter-valid now sees a broken rule file", () => {
  const dir = withRules((d) => {
    skillAt(d, ".claude", "demo");
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "git.md"), BROKEN_RULE);
  });
  try {
    const issues = malformedIn(entriesIn(dir));
    assert.deepEqual(
      issues.map((i) => i.path),
      [".claude/rules/git.md"],
    );
  } finally {
    cleanupTmpDir(dir);
  }
});

test("a rule in a SUBDIRECTORY is classified — the dir is read recursively", () => {
  // 🔴 THE CLASSIFIER USED TO BE FLAT (`<rules folder>/[^/]+\.md`) WHILE THE LOADER
  // WALKED THE DIRECTORY RECURSIVELY, so a nested rule was READ into the file
  // map and classified as nothing: never frontmatter-checked, never counted,
  // never weighed (zernie/testbud#262 §3). Vendor: all `.md` files under a rules
  // directory are discovered recursively.
  const dir = withRules((d) => {
    skillAt(d, ".claude", "demo");
    mkdirSync(join(d, ".claude", "rules", "team"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "team", "git.md"), BROKEN_RULE);
  });
  try {
    assert.deepEqual(
      malformedIn(entriesIn(dir)).map((i) => i.path),
      [".claude/rules/team/git.md"],
    );
  } finally {
    cleanupTmpDir(dir);
  }
});

test("a WELL-FORMED rule file is not flagged", () => {
  // The other half — the check must not fire merely because the layer is now
  // visible, which would be the loudest possible way to get this reverted.
  const dir = withRules((d) => {
    skillAt(d, ".claude", "demo");
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(
      join(d, ".claude", "rules", "ok.md"),
      `---\npaths: ["src/**"]\ndescription: "fine: quoted"\n---\n\nBody.\n`,
    );
  });
  try {
    const issues = malformedIn(entriesIn(dir));
    assert.deepEqual(issues, []);
  } finally {
    cleanupTmpDir(dir);
  }
});

test("rules alone are NOT a loadable machine", () => {
  // The additive promise. Rules are instructions, not an invocable surface, so
  // folding them into `surfaceDirs` would silently redefine "empty machine" for
  // every harness. A repo with rules and nothing else must still say so.
  const dir = withRules((d) => {
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "git.md"), BROKEN_RULE);
  });
  try {
    const surfaces = entriesIn(dir).filter((e) => e.surface !== "rule");
    assert.deepEqual(surfaces, [], "no invocable surface was invented");
  } finally {
    cleanupTmpDir(dir);
  }
});

test("a layout WITHOUT rules folders reads nothing and classifies nothing", () => {
  // Byte-for-byte the old behaviour for any harness that does not have the layer.
  const noRules = { ...claudeCodeLayout, rules: undefined };
  const dir = withRules((d) => {
    skillAt(d, ".claude", "demo");
    mkdirSync(join(d, ".claude", "rules"), { recursive: true });
    writeFileSync(join(d, ".claude", "rules", "git.md"), BROKEN_RULE);
  });
  try {
    const files = Object.keys(loadPlugin(diskView(dir), noRules).files);
    assert.equal(files.includes(".claude/rules/git.md"), false);
    assert.deepEqual(
      entriesIn(dir, noRules).filter((e) => e.surface === "rule"),
      [],
    );
  } finally {
    cleanupTmpDir(dir);
  }
});
