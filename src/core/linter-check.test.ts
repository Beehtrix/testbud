/** The dispatch of `checkLinterRule`: which reference is answered how. */
import { afterAll, describe, expect, it } from "vitest";

import { checkLinterRule } from "./linters.js";
import { cleanupTmpDir, makeTmpDir } from "./test-utils.js";

describe("checkLinterRule: reference -> answer", () => {
  const bare = makeTmpDir("linter-check-bare");
  afterAll(() => {
    cleanupTmpDir(bare);
  });

  // Guards: a crash when the name before the slash is a key every object has.
  it.each(Object.getOwnPropertyNames(Object.prototype))(
    "%s/x is an unknown linter",
    (name) => {
      expect(checkLinterRule(`${name}/x`, bare)).toEqual({
        exists: false,
        enabled: "unknown",
        linter: name,
        rule: "x",
        error: `Unknown linter: "${name}"`,
      });
    },
  );
});
