/**
 * Refresh `src/fixed/status.json`: is each fix of `src/fixed/entries.ts` merged, open or closed, and
 * how many stars has its project. The deploy runs it before every build and once a day; by hand:
 *
 *   npm run refresh:fixes --workspace @testbud/site
 *
 * One GitHub request per fix. All or nothing: if any fix cannot be read, the file stays as it was
 * (the page prints the day it was read) and the script exits 1 naming what failed.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENTRIES } from "../src/fixed/entries.ts";
import { readAll } from "./fix-status.ts";

const FILE = fileURLToPath(
  new URL("../src/fixed/status.json", import.meta.url),
);

const result = await readAll(ENTRIES, {
  fetch,
  token: process.env.GITHUB_TOKEN,
  today: new Date().toISOString().slice(0, 10),
});

if (result.kind === "failed") {
  for (const f of result.failures) console.error(`refresh-fixes: ${f}`);
  console.error("refresh-fixes: status.json left as it was");
  process.exitCode = 1;
} else {
  writeFileSync(FILE, `${JSON.stringify(result.status, null, 2)}\n`);
  const states = Object.values(result.status.pulls).map((p) => p.state);
  const count = (s: string): number => states.filter((x) => x === s).length;
  console.log(
    `refresh-fixes: ${String(count("merged"))} merged, ${String(count("open"))} open, ${String(count("closed"))} closed`,
  );
}
