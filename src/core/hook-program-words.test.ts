/**
 * A compiled Bash gate decides on the words bash passes on, however they were
 * written. The reading itself is `shell-syntax.test.ts`; this is what each
 * predicate answers about it, and which one also asks about the word as written.
 */
import { describe, expect, test } from "vitest";

import {
  experimental_defineHook,
  allow,
  deny,
  decideProgram,
  type ShellCommand,
} from "./hook-program.js";

const verdict = (asks: (command: ShellCommand) => boolean, command: string) =>
  decideProgram(
    experimental_defineHook({
      on: "PreToolUse",
      decide: (e) => (asks(e.command) ? deny("no") : allow()),
    }),
    { tool_name: "Bash", tool_input: { command } },
  ).kind;

const { raw } = String;

describe("`time` runs the command after it", () => {
  test.each([
    `time git push -f`,
    `"time" git push -f`,
    raw`\time -p git push -f`,
    `/usr/bin/time -o log git push -f`,
  ])("%s is a force push", (command) => {
    // Guards: the keyword and the program of that name read the same.
    expect(verdict((c) => c.runs("git push", { force: true }), command)).toBe(
      "deny",
    );
  });
});

describe("the operation is what bash runs", () => {
  test.each([
    raw`git push --force`,
    raw`git pu\sh --force`,
    raw`git \push -f`,
    raw`git $'\x70ush' -f`,
    raw`g\it push -f`,
    raw`git push --fo\rce`,
    raw`sudo git pu\sh -f`,
    raw`sudo g\it push -f`,
    `git 'push' -f`,
  ])("%s is a force push", (command) => {
    // Guards: a gate on an operation holds for every way of writing its words.
    expect(verdict((c) => c.runs("git push", { force: true }), command)).toBe(
      "deny",
    );
  });

  test.each([
    `rm -rf x`,
    raw`r\m -rf x`,
    raw`rm -r\f x`,
    `rm "-rf" x`,
    `rm -fr x`,
    `rm -r -f x`,
    `rm --recursive --force x`,
    `sudo rm -rf x`,
    `/bin/rm -rf x`,
  ])("%s is an rm -rf", (command) => {
    // Guards: a short cluster in a pattern means its letters, not one flag.
    expect(verdict((c) => c.runs("rm -rf"), command)).toBe("deny");
  });

  test.each([`rm -r x`, `rm -f x`, `rm x`, `echo rm -rf`])(
    "%s is not an rm -rf",
    (command) => {
      expect(verdict((c) => c.runs("rm -rf"), command)).toBe("allow");
    },
  );

  test("a one-dash word stays one word where the program has no such letters", () => {
    const deletes = (command: string) =>
      verdict((c) => c.runs("find -delete"), command);
    expect(deletes("find . -delete")).toBe("deny");
    expect(deletes("find . '-delete'")).toBe("deny");
    expect(deletes("find . -depth -empty -L")).toBe("allow");
  });

  test("an option that writes is seen in quotes too", () => {
    // Guards: a quoted argument is never dropped from the classifier's view.
    for (const command of ["find . '-delete'", "sort '-o' out in"])
      expect(
        verdict((c) => c.isSideEffecting(), command),
        command,
      ).toBe("deny");
  });
});

describe("a path is matched as bash opens it, and as it was written", () => {
  test.each([
    `echo x > protected/a`,
    raw`echo x > pro\tected/a`,
    raw`echo x > $'\x70rotected/a'`,
    raw`cp a pro\tected/a`,
    raw`dd if=a of=pro\tected/a`,
    raw`env -C pro\tected tee a`,
  ])("%s writes under protected/", (command) => {
    // Guards: a protected folder stays protected however its name is written.
    expect(verdict((c) => c.writesTo(["protected"]), command)).toBe("deny");
  });

  test.each([
    raw`rm pro\tected/a`,
    raw`cat --file=pro\tected/a`,
    raw`env --chdir=pro\tected cat a`,
  ])("%s touches protected/", (command) => {
    expect(verdict((c) => c.touches(["protected"]), command)).toBe("deny");
  });

  test("a bare Windows path is matched as written", () => {
    const share = raw`\\SERVER\share\secrets`;
    // Guards: bash drops these backslashes, and the path must still match.
    expect(verdict((c) => c.touches([share]), raw`type ${share}\k`)).toBe(
      "deny",
    );
    expect(verdict((c) => c.writesTo([share]), raw`tee ${share}\k`)).toBe(
      "deny",
    );
  });

  test("a target is listed once, in the spelling that matched", () => {
    const listed = (command: string, expected: readonly string[]) =>
      verdict(
        (c) =>
          JSON.stringify(c.writeTargets(["protected"])) ===
          JSON.stringify(expected),
        command,
      );
    expect(listed(raw`tee pro\tected/a protected/a`, ["protected/a"])).toBe(
      "deny",
    );
  });
});
