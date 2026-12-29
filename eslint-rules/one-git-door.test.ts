/**
 * `local/one-git-door`: every way this repository has started git fires, under
 * an alias, through a shell and through a helper; the same words as data, other
 * programs and calls of the door stay silent.
 */
import { RuleTester } from "eslint";
import tsparser from "@typescript-eslint/parser";
import { describe, it } from "vitest";

import rule from "./one-git-door.mjs";

RuleTester.describe = describe as never;
RuleTester.it = it as never;
RuleTester.itOnly = it.only as never;

const tester = new RuleTester({
  languageOptions: {
    parser: tsparser as never,
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

const CP = 'import { execSync, spawnSync } from "node:child_process";\n';
const started = [{ messageId: "started" }];

const FIRES: Readonly<Record<string, string>> = {
  "an arguments list": `${CP}spawnSync("git", ["status"]);`,
  "arguments held in a variable": `${CP}spawnSync("git", args, { cwd });`,
  "a full path": `${CP}spawnSync("/usr/bin/git", args);`,
  "a Windows program name": `${CP}spawnSync("git.exe", args);`,
  "a program held in a const": `${CP}const GIT = "git" as const;\nspawnSync(GIT, args);`,
  "one branch of a condition": `${CP}spawnSync(old ? "hg" : "git", args);`,
  "a command string": `${CP}execSync("git status");`,
  "a template": `${CP}execSync(\`git -C \${dir} status\`);`,
  "a concatenation": `${CP}execSync("git " + args);`,
  "a command string held in a const": `${CP}const line = \`git \${a}\`;\nexecSync(line);`,
  "the second command of a line": `${CP}execSync("cd x && git status");`,
  "a command substitution": `${CP}execSync('echo "$(git status)"');`,
  "a line behind env": `${CP}execSync(\`env \${unset} git \${a}\`);`,
  "a line behind an unknown word": `${CP}execSync(\`\${prefix} git status\`);`,
  "a shell given the line": `${CP}spawnSync("sh", ["-c", "git status"]);`,
  "a launcher given the program": `${CP}spawnSync("env", ["-u", "X", "git"]);`,
  "an alias": 'import { spawnSync as go } from "child_process";\ngo("git", a);',
  "a namespace": 'import * as cp from "node:child_process";\ncp.fork("git");',
  "an async runner":
    'import { x } from "tinyexec";\nawait x("git", args, { signal });',
  "a promisified starter":
    'import { execFile } from "node:child_process";\nconst go = promisify(execFile);\nawait go("git", args);',
  "a const that is a starter": `${CP}const go = execSync;\ngo("git status");`,
  "a helper that takes the line": `${CP}const git = (line: string) => execSync(line).toString();\ngit("git status");`,
  "a helper over a helper": `${CP}function a(l: string) { return execSync(l); }\nfunction b(l: string) { return a(l); }\nb("git status");`,
  "an injected runner": 'io.exec("git status");',
  "a runner of another file":
    'import { runOwnCommand } from "./run.js";\nrunOwnCommand("git status", "");',
  "a list given to any call":
    'import { go } from "./x.js";\ngo(s, ["git", "init"]);',
  "a program and a list given to any call":
    'import { go } from "./x.js";\ngo("git", ["init"]);',
  "a tagged template": 'import { $ } from "zx";\nawait $`git status`;',
  "a line no shell could read": `${CP}execSync("git status (");`,
};

const SILENT: Readonly<Record<string, string>> = {
  "the door":
    'import { git, inherited } from "./git.io.js";\ngit(inherited(cwd), ["status"]);',
  "another program": `${CP}spawnSync("npm", ["pack"]);`,
  "a program named like it": `${CP}spawnSync("git-lfs", ["version"]);`,
  "the word as an argument": `${CP}spawnSync("which", ["git"]);`,
  "the word in a line": `${CP}execSync("echo git");`,
  "the word in a quoted text": `${CP}execSync('echo "run git status"');`,
  "a command as data": 'const c = { input: { command: "git push --force" } };',
  "a command shown to a person": 'log("run git status");',
  "a predicate": 'event.runs("git push");',
  "a comparison": 'if (leaf.head === "git") go();',
  "a set of names": 'const S = new Set(["git", "npm"]);',
  "a regular expression over a line": '/git (\\w+)/.exec("git status");',
  "a helper that starts nothing":
    'const say = (l: string) => log(l);\nsay("git status");',
  "a call that calls itself": `const f = (l: string): string => f(l);\nf("git status");`,
};

const named = (cases: Readonly<Record<string, string>>) =>
  Object.entries(cases).map(([name, code]) => ({ name, code }));

tester.run("one-git-door", rule as never, {
  valid: named(SILENT),
  invalid: named(FIRES).map((c) => ({ ...c, errors: started })),
});
