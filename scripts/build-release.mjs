/**
 * Write `dist/release.json`: the commit this build was made from.
 *
 * `testbud init` pins the GitHub Action to it (`src/core/action-pin.ts`). The
 * release job builds, then semantic-release tags that same checkout, so the
 * commit here is the one the release tag names. The version is left out: it is
 * set in package.json after the build.
 *
 * No git here (a source archive) means no file: `init` then falls back to the
 * floating major tag. An older file is removed first, so it never names a
 * commit this build is not from.
 *
 * `.mjs` because `npm run build` must run on Node 22.12, which does not strip types.
 */
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "dist/release.json");
rmSync(out, { force: true });

const git = spawnSync("git", ["rev-parse", "--verify", "HEAD"], {
  cwd: root,
  encoding: "utf8",
});
const commit = git.status === 0 ? git.stdout.trim() : null;
if (commit === null) {
  console.warn(
    "[build-release] no git commit here: dist/release.json not written",
  );
} else {
  writeFileSync(out, `${JSON.stringify({ commit })}\n`);
  console.log(`[build-release] → dist/release.json (${commit})`);
}
