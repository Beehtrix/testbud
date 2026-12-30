/**
 * `irreversibleApprovals`: which `allowed-tools:` entries pre-approve a command
 * that cannot be undone, read through the Bash effect classifier. The command
 * pattern is parsed as Bash (`sudo`, `env`, short/long flags), not matched by a
 * regex. The rule module's own cases are in `../rules/`.
 */
import { describe, expect, it } from "vitest";

import type { AllowedToolEntry } from "./allowed-tools.js";
import {
  destroysWithoutReading,
  irreversibleApprovals,
} from "./irreversible-approvals.js";

/** A resolved `allowed-tools` entry as the scan carries it. */
function entry(raw: string): AllowedToolEntry {
  return {
    tool: raw.split("(")[0] ?? raw,
    raw,
    resolution: { kind: "known" },
  };
}

const kinds = (raws: readonly string[]) =>
  irreversibleApprovals(raws.map(entry)).map((a) => [a.entry, a.kind, a.what]);

describe("irreversibleApprovals — what a pre-approved Bash command destroys", () => {
  it("flags the four kinds with what each destroys", () => {
    expect(
      kinds([
        "Bash(rm -rf:*)",
        "Bash(git push --force:*)",
        "Bash(git reset --hard:*)",
        "Bash(psql -c 'DROP TABLE users':*)",
      ]),
    ).toEqual([
      ["Bash(rm -rf:*)", "delete-files", "deletes files"],
      [
        "Bash(git push --force:*)",
        "force-push",
        "force-pushes, which can overwrite remote history",
      ],
      [
        "Bash(git reset --hard:*)",
        "reset-hard",
        "resets hard, which discards uncommitted work",
      ],
      [
        "Bash(psql -c 'DROP TABLE users':*)",
        "drop-database",
        "drops or truncates database objects",
      ],
    ]);
  });

  it("a bare Bash or another tool is not a command prefix", () => {
    expect(irreversibleApprovals([entry("Bash"), entry("Read")])).toEqual([]);
  });
});

describe("irreversibleApprovals — wrappers and flags", () => {
  it("reads wrappers and short/long flags as Bash reads them", () => {
    for (const [raw, kind] of [
      ["Bash(sudo rm -rf:*)", "delete-files"],
      ["Bash(rm:*)", "delete-files"],
      ["Bash(rmdir:*)", "delete-files"],
      ["Bash(unlink:*)", "delete-files"],
      ["Bash(shred:*)", "delete-files"],
      ["Bash(git clean -fdx:*)", "delete-files"],
      ["Bash(git clean --force:*)", "delete-files"],
      ["Bash(git push -f:*)", "force-push"],
      ["Bash(git -C repo push --force:*)", "force-push"],
      ["Bash(env X=1 git push --force:*)", "force-push"],
      ["Bash(mysql -e 'drop database x':*)", "drop-database"],
      ["Bash(sqlite3 db 'TRUNCATE t':*)", "drop-database"],
      ["Bash(rm -rf * )", "delete-files"],
    ] as const) {
      expect(
        irreversibleApprovals([entry(raw)]).map((a) => a.kind),
        raw,
      ).toEqual([kind]);
    }
  });
});

describe("irreversibleApprovals — silent on safe grants", () => {
  it("stays silent on a grant that undoes nothing, a bare Bash, or another tool", () => {
    for (const raw of [
      "Bash(git status:*)",
      "Bash(npm test:*)",
      "Bash(git push --force-with-lease:*)",
      "Bash(git reset --soft:*)",
      "Bash(git clean -n:*)",
      "Bash(psql -c 'SELECT 1':*)",
      "Bash",
      "Bash(*)",
      "Bash(:*)",
      "Read",
      "Read(rm -rf:*)",
    ]) {
      expect(irreversibleApprovals([entry(raw)]), raw).toEqual([]);
    }
  });
});

describe("destroysWithoutReading — the commands that supply no shell leg", () => {
  it("holds for destroy-only commands, not for a push", () => {
    for (const pattern of ["rm -rf:*", "git reset --hard:*", "git clean -f:*"])
      expect(destroysWithoutReading(pattern), pattern).toBe(true);
    // A force push sends repository data to a remote: it keeps the exfil leg.
    expect(destroysWithoutReading("git push --force:*")).toBe(false);
    expect(destroysWithoutReading("git status:*")).toBe(false);
  });
});
