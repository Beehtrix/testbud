/**
 * What the generated workflow pins, for each thing a build can know about
 * itself, and the YAML the lint job gets from it.
 */
import { describe, expect, test } from "vitest";
import { load } from "js-yaml";
import {
  actionPin,
  actionUses,
  lintStepsYaml,
  type ActionPin,
} from "./action-pin.js";
import type { CiInstall } from "./ci-install.js";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const RELEASE = JSON.stringify({ commit: COMMIT });
const PUBLISHED: ActionPin = {
  kind: "commit",
  commit: COMMIT,
  version: "83.8.7",
};
const INSTALL: CiInstall = {
  kind: "npm",
  command: "npm ci",
  skipScripts: "--ignore-scripts",
};

describe("actionPin", () => {
  test("a published build with its commit pins that commit", () => {
    expect(actionPin({ version: "83.8.7", releaseJson: RELEASE })).toEqual(
      PUBLISHED,
    );
  });

  test.each([
    ["no file", null],
    ["not JSON", "{"],
    ["no commit", "{}"],
    ["a short commit", '{"commit":"0123456"}'],
    ["a tag for a commit", '{"commit":"v83.8.7"}'],
    ["a commit with YAML after it", `{"commit":"${COMMIT}\\n- run: x"}`],
  ])("a published build with %s falls back, never throws", (_, releaseJson) => {
    // Guards: a broken release.json breaking `init`, or reaching the workflow.
    expect(actionPin({ version: "83.8.7", releaseJson })).toEqual({
      kind: "version-only",
      version: "83.8.7",
    });
  });

  test.each(["0.0.0-semantically-released", "0.0.0", "unknown", ""])(
    "the unreleased version %j pins nothing, even with a commit",
    (version) => {
      // Guards: a checkout's own commit, which may not be on GitHub, in a workflow.
      expect(actionPin({ version, releaseJson: RELEASE })).toEqual({
        kind: "unreleased",
      });
    },
  );
});

describe("actionUses", () => {
  test("a commit pin names its version beside it", () => {
    expect(actionUses(PUBLISHED)).toBe(`zernie/testbud@${COMMIT} # v83.8.7`);
  });
});

/** The steps as GitHub reads them. */
const stepsOf = (yaml: string): unknown => load(yaml);

describe("lintStepsYaml", () => {
  test("a repo that declares testbud installs its lockfile first, and names no version", () => {
    const yaml = lintStepsYaml(
      PUBLISHED,
      { kind: "declared", install: INSTALL },
      "      ",
    );
    // Guards: npx resolving testbud's dependencies fresh, and an install
    // script running in the job whose token can write.
    expect(stepsOf(yaml)).toEqual([
      { run: "npm ci --ignore-scripts" },
      { uses: `zernie/testbud@${COMMIT}` },
    ]);
  });

  test("a repo that does not declare it names the exact version, and says to change both", () => {
    const yaml = lintStepsYaml(PUBLISHED, { kind: "undeclared" }, "      ");
    // Guards: CI running whatever was published last.
    expect(stepsOf(yaml)).toEqual([
      { uses: `zernie/testbud@${COMMIT}`, with: { version: "83.8.7" } },
    ]);
    const line = yaml.split("\n").find((l) => l.includes("version:"));
    // Guards: a commit bumped on its own, with the old testbud still running.
    expect(line?.split("#")[1]).toContain("commit");
  });

  test("a published build without its commit still names the version", () => {
    const pin: ActionPin = { kind: "version-only", version: "83.8.7" };
    expect(
      stepsOf(lintStepsYaml(pin, { kind: "undeclared" }, "")),
    ).toMatchObject([{ with: { version: "83.8.7" } }]);
  });

  test("an unreleased build names no version npm does not have", () => {
    const yaml = lintStepsYaml(
      { kind: "unreleased" },
      { kind: "undeclared" },
      "",
    );
    expect(yaml).not.toContain("version");
  });
});
