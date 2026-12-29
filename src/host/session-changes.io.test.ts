/** What git says a session changed, on real repositories. */
import { describe, it, beforeAll as before, afterAll as after } from "vitest";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { cleanupTmpDir, initGitRepo, makeTmpDir } from "../core/test-utils.js";
import { gitChangedFiles, gitHead } from "./session-changes.io.js";

describe("gitChangedFiles", () => {
  let tmpDir: string;

  before(() => {
    tmpDir = makeTmpDir();
    initGitRepo(tmpDir);
  });

  after(() => {
    cleanupTmpDir(tmpDir);
  });

  it("returns empty array when nothing changed", () => {
    const result = gitChangedFiles(tmpDir, "HEAD");
    assert.deepEqual(result, []);
  });

  it("detects modified files", () => {
    writeFileSync(join(tmpDir, "README.md"), "# changed");
    const result = gitChangedFiles(tmpDir, "HEAD");
    assert.ok(result.includes("README.md"));
  });

  it("detects new untracked files", () => {
    writeFileSync(join(tmpDir, "new-file.ts"), "export {}");
    const result = gitChangedFiles(tmpDir, "HEAD");
    assert.ok(result.includes("new-file.ts"));
  });

  it("returns sorted results", () => {
    writeFileSync(join(tmpDir, "z.ts"), "z");
    writeFileSync(join(tmpDir, "a.ts"), "a");
    const result = gitChangedFiles(tmpDir, "HEAD");
    assert.deepEqual(result, ["README.md", "a.ts", "new-file.ts", "z.ts"]);
  });

  it("throws on a ref that is not there, naming it", () => {
    assert.throws(() => gitChangedFiles(tmpDir, "no-such-ref"), /no-such-ref/);
  });
});

describe("gitHead", () => {
  let tmpDir: string;

  before(() => {
    tmpDir = makeTmpDir();
    initGitRepo(tmpDir);
  });

  after(() => {
    cleanupTmpDir(tmpDir);
  });

  it("returns a commit hash", () => {
    const head = gitHead(tmpDir);
    assert.ok(head);
    assert.match(head, /^[a-f0-9]{40}$/);
  });

  it("returns null for non-git directory", () => {
    const noGit = makeTmpDir();
    const head = gitHead(noGit);
    assert.equal(head, null);
    cleanupTmpDir(noGit);
  });
});
