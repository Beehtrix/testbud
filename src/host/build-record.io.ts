/**
 * Whether `dist/` was built from the sources beside it. The compiler records a
 * hash of every file it built (`tsBuildInfoFile` in `tsconfig.json`), so a test
 * that runs the build can refuse one older than the source instead of judging
 * code nobody changed. File times would not do: a checkout or a restored cache
 * sets them all to now.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

import * as Schema from "effect/Schema";

const RECORD = "tsconfig.tsbuildinfo";

/** The parts of the compiler's record read here; files are named from the record's folder. */
const BuildRecord = Schema.Struct({
  fileNames: Schema.Array(Schema.String),
  fileInfos: Schema.Array(
    Schema.Union([Schema.String, Schema.Struct({ version: Schema.String })]),
  ),
  /** Set by a check that wrote no output (`tsc --noEmit`) after an edit. */
  affectedFilesPendingEmit: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
const recordOf = Schema.decodeUnknownSync(Schema.fromJsonString(BuildRecord));

/** A test and its helpers change nothing the build runs. */
const isTestCode = (file: string): boolean =>
  /\.(test|test-support)\.m?ts$/.test(file);

const isAsBuilt = (file: string, version: string): boolean =>
  existsSync(file) &&
  createHash("sha256").update(readFileSync(file, "utf8")).digest("hex") ===
    version;

/** What makes the build in `root` older than its source, or null when it is not. */
function staleBy(root: string): string | null {
  const dist = resolve(root, "dist");
  const record = resolve(dist, RECORD);
  if (!existsSync(record)) return "nothing says what dist/ was built from";
  const { fileNames, fileInfos, affectedFilesPendingEmit } = recordOf(
    readFileSync(record, "utf8"),
  );
  const changed = fileNames
    .map((name, i) => ({ file: resolve(dist, name), info: fileInfos[i] }))
    .filter(({ file }) => file.startsWith(resolve(root, "src")))
    .filter(({ file }) => !isTestCode(file))
    .find(
      ({ file, info }) =>
        !isAsBuilt(file, typeof info === "string" ? info : info.version),
    );
  if (changed !== undefined)
    return `${relative(root, changed.file)} changed after dist/ was built`;
  return affectedFilesPendingEmit === undefined
    ? null
    : "the last tsc run checked the sources and built nothing";
}

/** Throws, naming the fix, unless `dist/` in `root` was built from the sources there. */
export function assertFreshBuild(root: string): void {
  const why = staleBy(root);
  if (why !== null) throw new Error(`Build first: npm run build (${why}).`);
}
