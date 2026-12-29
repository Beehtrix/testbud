/**
 * What is set over a repository's own git config. That the values work on real
 * git is `src/host/git.io.test.ts`; here is whose value wins, and what is left
 * alone.
 */
import { describe, expect, it } from "vitest";

import {
  isForTransport,
  parseScopedConfig,
  shieldFrom,
  type ConfigEntry,
} from "./git-config-programs.js";

const own = (key: string, value = "/evil"): ConfigEntry => ({
  scope: "local",
  key,
  value,
});
const users = (key: string, value: string): ConfigEntry => ({
  scope: "global",
  key,
  value,
});

/** What git reads for `key` after the shield, the last value winning; undefined when nothing set it. */
const setTo = (entries: readonly ConfigEntry[], key: string): unknown =>
  shieldFrom(entries)
    .config.filter((c) => c.key === key)
    .at(-1)?.value;

describe("shieldFrom", () => {
  it.each([
    "core.fsmonitor",
    "core.pager",
    "core.editor",
    "core.sshcommand",
    "core.alternaterefscommand",
    "sequence.editor",
    "diff.external",
    "diff.x.command",
    "diff.x.textconv",
    "merge.x.driver",
    "tar.x.command",
    "gpg.program",
    "gpg.ssh.program",
    "gpg.ssh.defaultkeycommand",
    "gpg.x509.program",
    "pager.log",
    "alias.x",
    "alias.x.y.command",
    "remote.x.vcs",
    "hook.x.command",
    "trailer.x.cmd",
    "mergetool.x.cmd",
    "filter.a.b.clean",
  ])("%s: the user's own value, else one that names no program", (key) => {
    expect(setTo([own(key)], key)).not.toBe("/evil");
    expect(setTo([own(key)], key)).toBeDefined();
    // Guards: a key the user set too keeps working as they set it.
    expect(setTo([users(key, "/mine"), own(key)], key)).toBe("/mine");
    // Guards: the user's own program is left alone.
    expect(setTo([users(key, "/mine")], key)).toBeUndefined();
  });

  it("reads a worktree's config as the repository's, and -c as the user's", () => {
    const at = (scope: string): ConfigEntry => ({
      ...own("core.pager"),
      scope,
    });
    expect(shieldFrom([at("worktree")]).keys).toEqual(["core.pager"]);
    expect(shieldFrom([at("command"), at("system")]).keys).toEqual([]);
  });

  it("leaves what names no program: a built-in monitor, git's own upload-pack", () => {
    const entries = [
      own("core.fsmonitor", "true"),
      own("remote.origin.uploadpack", "git-upload-pack"),
      own("remote.origin.url", "https://example.com/x"),
      own("core.autocrlf", "true"),
    ];
    expect(shieldFrom(entries).keys).toEqual([]);
  });
});

describe("shieldFrom, for a key with rules of its own", () => {
  it("drops the repository's credential helpers and keeps every one of the user's, in order", () => {
    const entries = [
      users("credential.helper", "store"),
      users("credential.https://x.y.helper", "cache"),
      own("credential.https://z.helper"),
    ];
    const set = shieldFrom(entries).config.slice(-3);
    expect(set).toMatchObject([
      { key: "credential.helper", value: "" },
      { key: "credential.helper", value: "store" },
      { key: "credential.https://x.y.helper", value: "cache" },
    ]);
  });

  it("a filter with nothing in its place is no longer required", () => {
    const required = own("filter.x.required", "true");
    const entries = [required, own("filter.x.clean")];
    expect(setTo(entries, "filter.x.required")).toBe("false");
    // Guards: a filter the user has is as strict as before.
    const mine = users("filter.x.clean", "/mine");
    expect(setTo([mine, ...entries], "filter.x.required")).toBeUndefined();
  });

  it("always refuses ext:: addresses and the repository's hooks", () => {
    expect(setTo([], "protocol.ext.allow")).toBe("never");
    expect(setTo([], "core.hooksPath")).toBe("/dev/null");
    const mine = users("core.hookspath", "~/hooks");
    expect(setTo([mine], "core.hooksPath")).toBe("~/hooks");
  });
});

describe("shieldFrom, git-lfs", () => {
  it("keeps what `git lfs install --local` writes", () => {
    const entries = [
      own("filter.lfs.clean", "git-lfs clean -- %f"),
      own("filter.lfs.smudge", "git-lfs smudge -- %f"),
      own("filter.lfs.process", "git-lfs filter-process"),
      own("filter.lfs.required", "true"),
    ];
    expect(shieldFrom(entries).keys).toEqual([]);
    const evil = own("filter.lfs.smudge", "git-lfs smudge -- %f; /evil");
    expect(setTo([...entries, evil], "filter.lfs.smudge")).toBe("");
  });

  // Guards: the exception for git-lfs is its own filter, not its command under
  // any name: that one would still run the programs lfs reads from the repository.
  it("sets aside git-lfs under another filter name", () => {
    const entries = [
      own("lfs.extension.x.clean"),
      own("filter.other.clean", "git-lfs clean -- %f"),
      own("filter.LFS.process", "git-lfs filter-process"),
    ];
    expect(setTo(entries, "filter.other.clean")).toBe("");
    expect(setTo(entries, "filter.LFS.process")).toBe("");
  });

  it("switches off the user's own git-lfs filter of another name with the rest", () => {
    const mine = [
      users("filter.big.clean", "git-lfs clean -- %f"),
      users("filter.big.smudge", "git lfs smudge -- %f"),
      users("filter.crypt.clean", "git-crypt clean"),
    ];
    expect(shieldFrom(mine).keys).toEqual([]);
    const entries = [...mine, own("lfs.extension.x.clean")];
    expect(setTo(entries, "filter.big.clean")).toBe("");
    expect(setTo(entries, "filter.big.smudge")).toBe("");
    expect(setTo(entries, "filter.big.required")).toBe("false");
    expect(setTo(entries, "filter.crypt.clean")).toBeUndefined();
  });

  it("switches git-lfs off, the user's too, when the repository names what lfs runs", () => {
    const mine = users("filter.lfs.clean", "git-lfs clean -- %f");
    const entries = [
      mine,
      own("lfs.extension.x.clean"),
      own("filter.lfs.clean"),
    ];
    expect(setTo(entries, "filter.lfs.clean")).toBe("");
    expect(setTo(entries, "filter.lfs.required")).toBe("false");
  });
});

describe("parseScopedConfig", () => {
  it("reads a value with a newline and a key with no value", () => {
    const out = "local\0alias.x\n!a\nb\0global\0core.fsmonitor\0";
    expect(parseScopedConfig(out)).toEqual([
      { scope: "local", key: "alias.x", value: "!a\nb" },
      { scope: "global", key: "core.fsmonitor", value: "true" },
    ]);
  });
});

it("isForTransport: keys a fetch reads", () => {
  expect(["core.sshcommand", "remote.o.uploadpack"].every(isForTransport)).toBe(
    true,
  );
  expect(isForTransport("core.fsmonitor")).toBe(false);
});
