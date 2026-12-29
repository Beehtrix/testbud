/**
 * `local/one-git-door` — git is started in one module and nowhere else.
 *
 * One sentence: outside `src/host/git.io.ts`, no code may start a process that
 * runs git; call that module (`git`, `tryGit`) instead.
 *
 * WHY (#681). testbud runs git in repositories it did not write, and a
 * repository's own config can name programs git starts by itself. The door sets
 * those aside before each call. A `spawnSync("git", …)` written anywhere else
 * works, passes its tests and runs the repository's program.
 *
 * WHAT COUNTS AS STARTING A PROCESS. A call or a tagged template of:
 *
 *   - anything imported from a process module (`node:child_process`,
 *     `tinyexec`, `execa`, …), under any alias, or a member of its namespace;
 *   - anything NAMED like one (`exec`, `tryRunX`, `io.exec`): an injected
 *     runner and a helper of another file have no import to go by;
 *   - a function of the same file that hands one of its parameters to one of
 *     the above, and a `const` that is one of the above (`promisify(execFile)`).
 *
 * WHAT COUNTS AS GIT. The program `git` (`/usr/bin/git`, `git.exe`), given as
 * the program, as the first element of a list, or anywhere a shell would run
 * it: command strings go through the shell parser, so `cd x && git status` is
 * git and `echo git` is not. A value is followed through one `const`, a
 * condition, a concatenation and a template. An unknown part of a command
 * counts as a word.
 *
 * A list whose first element is `git`, or `"git"` followed by a list, is
 * reported in any call: that shape has no other meaning.
 *
 * WHAT IT CANNOT SEE: a command built in another file and passed in as a
 * variable, and a runner of another file whose name says nothing (`go("git
 * status")`). Tests and `scripts/` are out of scope: they make their own
 * repositories.
 */
import { createRequire } from "node:module";

const { parse } = createRequire(import.meta.url)("sh-syntax/sync");

/** Modules whose exports start processes. */
const PROCESS_MODULES = new Set([
  "node:child_process",
  "child_process",
  "tinyexec",
  "execa",
  "cross-spawn",
  "zx",
]);

/** `exec`, `execSync`, `runCommand`, `trySpawn`; not `runs` or `execute`. */
const STARTER_NAME =
  /^(?:(?:try|safe|do)?(?:Exec|Spawn|Run)|exec|spawn|run)(?:[A-Z]\w*)?$/;

/** Programs that run the program named in their arguments. */
const LAUNCHERS = new Set([
  "command",
  "env",
  "exec",
  "nice",
  "nohup",
  "sudo",
  "time",
  "timeout",
  "xargs",
]);

const SHELLS = new Set(["bash", "dash", "sh", "zsh"]);

/** Stands for a part of a command the rule cannot read. */
const HOLE = "__UNKNOWN__";

const baseName = (program) => program.split(/[\\/]/).at(-1) ?? "";
const isGit = (word) => /^git(?:\.exe)?$/.test(baseName(word));

/** Whether a program started with these words is git, or starts it. */
function wordsRunGit([program = "", ...rest]) {
  if (isGit(program)) return true;
  if (SHELLS.has(baseName(program))) return rest.some(shellRunsGit);
  const launches = LAUNCHERS.has(baseName(program)) || program === HOLE;
  return launches && rest.some(isGit);
}

/** The text of a shell word, with a hole for each part only a shell can know. */
const wordText = (node) =>
  (node.parts ?? [])
    .map((p) => p.value ?? (p.type === "DblQuoted" ? wordText(p) : HOLE))
    .join("");

/** Whether any command under a shell syntax node runs git. */
function nodeRunsGit(node) {
  if (typeof node !== "object" || node === null) return false;
  if (node.type === "CallExpr" && wordsRunGit(node.args.map(wordText)))
    return true;
  return Object.values(node).some(nodeRunsGit);
}

/** Whether a shell given `text` would run git. */
function shellRunsGit(text) {
  if (!text.includes("git")) return false;
  try {
    return nodeRunsGit(parse(text, { keepComments: false }));
  } catch {
    // Not a script the parser reads (a hole can break one): say so by firing.
    return /(?:^|\W)git\s/.test(text);
  }
}

/** The node under type assertions. */
const bare = (node) =>
  node?.type === "TSAsExpression" ||
  node?.type === "TSSatisfiesExpression" ||
  node?.type === "TSNonNullExpression"
    ? bare(node.expression)
    : node;

const isFunction = (node) =>
  node?.type === "ArrowFunctionExpression" ||
  node?.type === "FunctionExpression" ||
  node?.type === "FunctionDeclaration";

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Forbid starting git outside the module that shields it.",
    },
    schema: [],
    messages: {
      started:
        "This starts git with whatever program the repository's own config names. " +
        "Call `git` or `tryGit` from src/host/git.io.ts, which sets those programs aside (#681).",
    },
  },
  create(context) {
    const { sourceCode } = context;

    function definitionOf(identifier) {
      let scope = sourceCode.getScope(identifier);
      while (scope !== null) {
        const found = scope.set.get(identifier.name);
        if (found !== undefined) return found.defs[0];
        scope = scope.upper;
      }
      return undefined;
    }

    /** The value a `const x = …` gives an identifier. */
    function constValue(identifier) {
      const def = definitionOf(identifier);
      const plain =
        def?.type === "Variable" &&
        def.parent.kind === "const" &&
        def.node.id.type === "Identifier";
      return plain ? (bare(def.node.init) ?? undefined) : undefined;
    }

    /** Every text an expression can be, holes for what is not known here. */
    function textsOf(expression, hops = 1) {
      const node = bare(expression);
      switch (node?.type) {
        case "Literal":
          return [typeof node.value === "string" ? node.value : HOLE];
        case "TemplateLiteral":
          return node.quasis.reduce(
            (texts, quasi, i) => {
              const hole = node.expressions[i - 1];
              const parts = hole === undefined ? [""] : textsOf(hole, hops);
              return texts.flatMap((t) =>
                parts.map((p) => t + p + (quasi.value.cooked ?? "")),
              );
            },
            [""],
          );
        case "BinaryExpression": {
          const right = textsOf(node.right, hops);
          return textsOf(node.left, hops).flatMap((l) =>
            right.map((r) => l + r),
          );
        }
        case "ConditionalExpression":
          return [node.consequent, node.alternate].flatMap((n) =>
            textsOf(n, hops),
          );
        case "LogicalExpression":
          return [node.left, node.right].flatMap((n) => textsOf(n, hops));
        case "Identifier": {
          const value = hops > 0 ? constValue(node) : undefined;
          return value === undefined ? [HOLE] : textsOf(value, hops - 1);
        }
        default:
          return [HOLE];
      }
    }

    /** The elements of a list, when the expression is one. */
    function listOf(expression) {
      const node = bare(expression);
      const list = node?.type === "Identifier" ? constValue(node) : node;
      return list?.type === "ArrayExpression" ? list.elements : undefined;
    }

    const wordsOf = (list) => list.map((e) => textsOf(e)[0] ?? HOLE);

    /** Whether an expression is, or comes out of, a parameter of `fn`. */
    function fromParameter(expression, fn) {
      const node = bare(expression);
      if (node?.type === "MemberExpression")
        return fromParameter(node.object, fn);
      if (node?.type === "TemplateLiteral")
        return node.expressions.some((e) => fromParameter(e, fn));
      if (node?.type !== "Identifier") return false;
      const def = definitionOf(node);
      if (def?.type === "Parameter") return def.node === fn;
      return def?.type === "Variable" && fromParameter(def.node.init, fn);
    }

    /** Whether `fn` hands one of its parameters to a starter. */
    function forwards(fn, seen) {
      const visit = (node) => {
        if (typeof node !== "object" || node === null) return false;
        if (Array.isArray(node)) return node.some(visit);
        if (typeof node.type !== "string") return false;
        if (
          node.type === "CallExpression" &&
          node.arguments.some((a) => fromParameter(a, fn)) &&
          startsProcess(node.callee, seen)
        )
          return true;
        return (sourceCode.visitorKeys[node.type] ?? []).some((k) =>
          visit(node[k]),
        );
      };
      return visit(fn.body);
    }

    /** Whether a callee is an import from a process module. */
    function importedStarter(callee) {
      const root =
        callee.type === "MemberExpression" ? bare(callee.object) : callee;
      if (root.type !== "Identifier") return false;
      const def = definitionOf(root);
      return (
        def?.type === "ImportBinding" &&
        PROCESS_MODULES.has(def.parent.source.value)
      );
    }

    /** Whether calling `expression` starts a process with what it is given. */
    function startsProcess(expression, seen = new Set()) {
      const node = bare(expression);
      if (node === undefined || seen.has(node)) return false;
      if (importedStarter(node)) return true;
      if (node.type === "MemberExpression")
        return (
          node.property.type === "Identifier" &&
          node.object.type !== "Literal" &&
          STARTER_NAME.test(node.property.name)
        );
      // `promisify(execFile)`, `bind(spawn, …)`
      if (node.type === "CallExpression")
        return node.arguments.some((a) => startsProcess(a, seen));
      if (node.type !== "Identifier") return false;
      if (STARTER_NAME.test(node.name) || node.name === "$") return true;
      const def = definitionOf(node);
      const value = def?.type === "FunctionName" ? def.node : constValue(node);
      if (value === undefined) return false;
      const next = new Set([...seen, node]);
      return isFunction(value)
        ? !seen.has(value) && forwards(value, new Set([...next, value]))
        : ["Identifier", "CallExpression", "MemberExpression"].includes(
            value.type,
          ) && startsProcess(value, next);
    }

    /** `f(["git", …])` and `f("git", […])`, whoever `f` is. */
    function looksLikeGit(args) {
      if (args.length > 1 && listOf(args[1]) !== undefined)
        if (textsOf(args[0]).some(isGit)) return true;
      return args.some((a) => {
        const list = listOf(a);
        return list !== undefined && list.length > 1 && isGit(wordsOf(list)[0]);
      });
    }

    /** Whether a starter given `args` runs git: a program and its list, a list, or a line. */
    function givenGit(args) {
      const list = args.length > 1 ? listOf(args[1]) : undefined;
      if (list !== undefined && listOf(args[0]) === undefined)
        return textsOf(args[0]).some((program) =>
          wordsRunGit([program, ...wordsOf(list)]),
        );
      return args.some((a) => {
        const words = listOf(a);
        return words === undefined
          ? textsOf(a).some((t) => isGit(t) || shellRunsGit(t))
          : wordsRunGit(wordsOf(words));
      });
    }

    return {
      CallExpression(node) {
        const args = node.arguments;
        if (args.length === 0) return;
        if (
          looksLikeGit(args) ||
          (startsProcess(node.callee) && givenGit(args))
        )
          context.report({ node, messageId: "started" });
      },
      TaggedTemplateExpression(node) {
        if (startsProcess(node.tag) && textsOf(node.quasi).some(shellRunsGit))
          context.report({ node, messageId: "started" });
      },
    };
  },
};
