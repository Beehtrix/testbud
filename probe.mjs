import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const seen = {};
const run = (kind, args, env, cwd) =>
  new Promise((done) => {
    const t0 = Date.now();
    const c = spawn("claude", args, { env, cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", said = 0;
    c.stdout.on("data", (d) => { out += d; if (/✔/.test(out) && !said) said = Date.now() - t0; });
    c.stderr.on("data", (d) => (out += d));
    let hung = false;
    const t = setTimeout(() => { hung = true; c.kill("SIGKILL"); }, 20000);
    c.on("close", (code, sig) => {
      clearTimeout(t);
      const s = (seen[kind] ??= { runs: 0, hung: 0, hungAfterDone: 0, bad: 0, slowestOk: 0 });
      s.runs++;
      if (hung) { s.hung++; if (said) s.hungAfterDone++; }
      else if (code !== 0) { s.bad++; console.log(kind, code, sig, out.slice(-300)); }
      else s.slowestOk = Math.max(s.slowestOk, Date.now() - t0);
      done();
    });
  });
const lane = async (end) => {
  while (Date.now() < end) {
    const at = mkdtempSync(join(tmpdir(), "p-"));
    const cfg = join(at, "home/config"), repo = join(at, "repo/.claude-plugin"), cwd = join(at, "empty");
    for (const d of [cfg, repo, cwd]) mkdirSync(d, { recursive: true });
    writeFileSync(join(cfg, ".claude.json"), '{"hasCompletedOnboarding":true}');
    writeFileSync(join(repo, "plugin.json"), '{"name":"mine","version":"1.0.0","description":"d"}');
    writeFileSync(join(repo, "marketplace.json"), '{"name":"m","owner":{"name":"o"},"plugins":[{"name":"mine","description":"d","source":"./"}]}');
    const env = { PATH: process.env.PATH, HOME: join(at, "home"), TMPDIR: process.env.TMPDIR, CLAUDE_CONFIG_DIR: cfg, ANTHROPIC_API_KEY: "mock", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
    await run("add", ["plugin", "marketplace", "add", join(at, "repo")], env, cwd);
    await run("install", ["plugin", "install", "mine@m"], env, cwd);
    await run("list", ["plugin", "list"], env, cwd);
  }
};
const end = Date.now() + Number(process.env.SECS ?? 420) * 1000;
await Promise.all(Array.from({ length: 6 }, () => lane(end)));
console.log("RESULT", JSON.stringify(seen));
