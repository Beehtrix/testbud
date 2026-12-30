/**
 * Every price, held to the real programs: what the audit takes points for must
 * be what the agent does. The repository charged is the one the grid plants
 * (`./planted-problems.test.ts`), and beside it runs the same repository with
 * the mistake taken out. Both have to come out as the price says, so a test
 * that would call anything broken fails on the second.
 *
 * A price without a cell for each agent does not compile. A cell is a proof run
 * here, a pointer to the `*.binary.test.ts` file that already holds it, or
 * `notCharged`, which fails once the audit starts to charge.
 *
 * WHAT IT DOES NOT COVER: the colour half of `frontmatter-value`, which no
 * headless session shows; an import in another letter case, which the file
 * system decides; and the 404 for an unknown model comes from an endpoint of
 * ours, which answers as Anthropic's does.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { keys } from "remeda";
import { describe, expect, it } from "vitest";

/* eslint-disable local/no-harness-names -- a program is asked in its own words, by the probe in its own folder; each `suite` below needs a cell for a new harness */
import {
  agentAnswers,
  agentGetsItsTools,
  agentLosesShell,
  skillOfferedByItsHeader,
  skillReadsUnasked,
} from "./adapters/claude-code/price-proofs.test-support.js";
import { runSession as claudeSession } from "./adapters/claude-code/scripted-session.test-support.js";
import { runSession as codexSession } from "./adapters/codex/scripted-session.test-support.js";
/* eslint-enable local/no-harness-names */
import type { TestableAdapter } from "./core/harness-test-spec.js";
import { HOOK_CHECK_REF } from "./core/hook-command.js";
import { cleanupTmpDir } from "./core/test-utils.js";
import type { PriceId } from "./rules/prices.js";
import { testWithBinary } from "./testing/binaries.test-support.js";
import { reportDeductions } from "./testing/graded.test-support.js";
import { suite } from "./testing/harnesses.test-support.js";
import {
  healthyRepo,
  PLANTS,
} from "./testing/planted-problems.test-support.js";
import {
  commandRuns,
  hookCallsServer,
  hookFires,
  importedFile,
  importedFolder,
  importReachesModel,
  MARK_HOOK,
  MARKING_SERVER,
  PING_SCRIPT,
  PINGED,
  respell,
  serverStarts,
  withFiles,
  withNotesServer,
  withServers,
  type Proof,
  type Session,
} from "./testing/price-proofs.test-support.js";
import type { Files } from "./testing/setup-files.test-support.js";
import {
  readBy,
  repoOnDisk,
  scanUnder,
} from "./testing/shared-repo.test-support.js";

/** What one agent's audit and program say of one price. */
type Cell = (price: PriceId) => (adapter: TestableAdapter) => void;

const plantedRepo = (price: PriceId, adapter: TestableAdapter): Files => ({
  ...healthyRepo(adapter),
  ...PLANTS[price](adapter),
});

/** The prices the audit charges for a repository of these files. */
function charged(adapter: TestableAdapter, files: Files): readonly string[] {
  const dir = repoOnDisk({ files });
  try {
    return reportDeductions(scanUnder(dir, [readBy(adapter)])).map((d) => d.id);
  } finally {
    cleanupTmpDir(dir);
  }
}

/** Several programs start at once, on a machine that may be busy. */
const PATIENTLY = { timeout: 90_000 };

/** One proof: the audit tells the two repositories apart, and so does the program. */
function proveOne(
  price: PriceId,
  adapter: TestableAdapter,
  { shape, fix, ask, broken = "does nothing" }: Proof,
): void {
  const title = shape?.title ?? "the planted file";
  const planted = plantedRepo(price, adapter);
  const wrong = shape?.from(planted, adapter) ?? planted;
  const right = fix(wrong, adapter);
  it(`${title} is charged, and not once corrected`, () => {
    expect(charged(adapter, wrong)).toEqual([price]);
    expect(charged(adapter, right)).toEqual([]);
  });
  const run = testWithBinary(adapter.runtime.agentBinary);
  run(`${title} ${broken}`, PATIENTLY, async () => {
    expect(await ask(adapter, wrong)).toBe(broken);
  });
  // Guards: a session where nothing ever works, which proves any charge.
  run(`${title} works once corrected`, PATIENTLY, async () => {
    expect(await ask(adapter, right)).toBe("works");
  });
}

/** Run here; the first proof is about the file the grid plants. */
const proven =
  (...proofs: readonly [Proof, ...(readonly Proof[])]): Cell =>
  (price) =>
  (adapter) => {
    for (const proof of proofs) proveOne(price, adapter, proof);
  };

/** Held by another file, which runs the program on this mistake and on a control. */
const heldBy =
  (file: string): Cell =>
  (price) =>
  (adapter) => {
    it(`is charged, and ${file} holds it`, () => {
      expect(charged(adapter, plantedRepo(price, adapter))).toHaveLength(1);
      expect(existsSync(join(import.meta.dirname, file))).toBe(true);
    });
  };

/** The same, for a file in the agent's own folder. */
const heldByItsOwn =
  (name: string): Cell =>
  (price) =>
  (adapter) => {
    heldBy(`adapters/${adapter.name}/${name}.binary.test.ts`)(price)(adapter);
  };

/** The audit takes no points here, so there is nothing to prove. */
const notCharged: Cell = (price) => (adapter) => {
  it("costs nothing, so it needs no proof", () => {
    expect(charged(adapter, plantedRepo(price, adapter))).toEqual([]);
  });
};

/** testbud's own check, absent: the control puts a script there. */
const scriptGone = (session: Session): Proof => ({
  fix: withFiles({ [HOOK_CHECK_REF]: `${MARK_HOOK}\n` }),
  ask: commandRuns(session),
});

const unknownEvent: Proof = {
  fix: respell("PreToolUsed", "PreToolUse"),
  ask: hookFires(),
};

const mistypedMatcher: Proof = {
  fix: respell("Bsah", "Bash"),
  ask: hookFires(),
};

/** A server whose name holds "_", as many real ones do. */
const REAL_NAME = "Google_Calendar";
const NARROW = "mcp__[^_]+__.*";

/** The project declares that server: with none declared, a miss is only advice. */
const declaresIt = withServers({ [REAL_NAME]: PINGED });

/** A matcher for every MCP tool that misses that server's. */
const narrowMatcher = (session: Session): Proof => ({
  shape: {
    title: "a matcher too narrow for a real server's name",
    from: (repo, adapter) => ({
      ...respell("echo hi", MARK_HOOK)(
        respell("Bsah", NARROW)(declaresIt(repo, adapter), adapter),
        adapter,
      ),
      ...PING_SCRIPT,
    }),
  },
  fix: respell(NARROW, "mcp__.*__.*"),
  ask: commandRuns(async (start) => {
    const ended = await session(start);
    // Guards: a server that did not start, whose tool no matcher could meet.
    expect(JSON.stringify(ended.requests[0])).toContain(REAL_NAME);
    return ended;
  }),
});

const unnamedTool = (
  options: Parameters<typeof hookCallsServer>[0],
): Proof => ({
  shape: {
    title: "the planted hook, on a server that runs",
    from: withNotesServer,
  },
  fix: respell('"server":"notes"', '"server":"notes","tool":"ping"'),
  ask: hookCallsServer(options),
});

/** Only the servers' own consent stands between a project's config and a start. */
const TRUSTED = { settings: { enableAllProjectMcpServers: true } };

/** No server of the config is started; the fix is one that is. */
const noServer = (
  options: Parameters<typeof serverStarts>[0],
): Pick<Proof, "fix" | "ask"> => ({
  fix: withServers(MARKING_SERVER),
  ask: serverStarts(options),
});

const claudeServerCall = "mcp__Google_Calendar__ping";

const PROOFS: Readonly<Record<PriceId, (price: PriceId) => void>> = {
  "trifecta-unit": (price) => {
    suite(price, {
      "claude-code": heldByItsOwn("unit-approvals")(price),
      codex: notCharged(price),
    });
  },
  import: (price) => {
    suite(price, {
      "claude-code": proven(
        { fix: importedFile, ask: importReachesModel() },
        {
          shape: { title: "an import of a folder", from: importedFolder },
          fix: respell("@notes/not-there.md", "@notes/not-there.md/in-it.md"),
          ask: importReachesModel(),
        },
      )(price),
      codex: notCharged(price),
    });
  },
  "missing-hook": (price) => {
    suite(price, {
      "claude-code": proven(scriptGone(claudeSession))(price),
      // eslint-disable-next-line local/no-harness-names -- that agent's own way to start it
      codex: proven(scriptGone(codexSession))(price),
    });
  },
  "hook-event": (price) => {
    suite(price, {
      "claude-code": proven(unknownEvent)(price),
      codex: proven(unknownEvent)(price),
    });
  },
  "skill-left-out": (price) => {
    suite(price, {
      "claude-code": notCharged(price),
      codex: heldBy("skill-load.binary.test.ts")(price),
    });
  },
  "dead-tool": (price) => {
    suite(price, {
      "claude-code": proven(
        {
          fix: respell("AskUserQuestion", "WebFetch"),
          ask: agentGetsItsTools,
        },
        {
          shape: {
            title: "a misspelled tool",
            from: respell("AskUserQuestion", "Grepp"),
          },
          fix: respell("Grepp", "Grep"),
          ask: agentGetsItsTools,
        },
      )(price),
      codex: notCharged(price),
    });
  },
  "disallowed-typo": (price) => {
    suite(price, {
      "claude-code": proven({
        fix: respell("Bsah", "Bash"),
        ask: agentLosesShell,
      })(price),
      codex: notCharged(price),
    });
  },
  "allowed-tools-typo": (price) => {
    suite(price, {
      "claude-code": proven({
        fix: respell("Reed", "Read"),
        ask: skillReadsUnasked,
      })(price),
      codex: notCharged(price),
    });
  },
  frontmatter: (price) => {
    suite(price, {
      "claude-code": heldByItsOwn("agent-fields")(price),
      codex: notCharged(price),
    });
  },
  "frontmatter-value": (price) => {
    suite(price, {
      "claude-code": proven({
        fix: respell("sonet", "sonnet"),
        ask: agentAnswers,
        broken: "fails",
      })(price),
      codex: notCharged(price),
    });
  },
  "mcp-server": (price) => {
    suite(price, {
      "claude-code": proven(noServer(TRUSTED), {
        ...noServer(TRUSTED),
        shape: {
          title: "a server with no command",
          from: withServers({ marks: {} }),
        },
      })(price),
      // The whole session is lost: Codex ends before it asks its model.
      codex: proven({ ...noServer({}), broken: "fails" })(price),
    });
  },
  "mcp-hook": (price) => {
    suite(price, {
      "claude-code": proven(unnamedTool(TRUSTED))(price),
      codex: proven(unnamedTool({}))(price),
    });
  },
  fence: (price) => {
    suite(price, {
      "claude-code": proven({
        fix: respell("name: planted", "---\nname: planted"),
        ask: skillOfferedByItsHeader,
      })(price),
      // Charged as `skill-left-out`: there the skill is not offered at all.
      codex: heldBy("skill-load.binary.test.ts")(price),
    });
  },
  "plugin-layout": (price) => {
    suite(price, {
      "claude-code": heldByItsOwn("manifest-folder")(price),
      codex: notCharged(price),
    });
  },
  "hook-block": (price) => {
    suite(price, {
      "claude-code": heldByItsOwn("hook-block")(price),
      codex: notCharged(price),
    });
  },
  "dead-matcher": (price) => {
    suite(price, {
      "claude-code": proven(
        mistypedMatcher,
        narrowMatcher((start) =>
          claudeSession({
            ...start,
            model: [{ tool: claudeServerCall, input: {} }, { text: "done" }],
          }),
        ),
      )(price),
      codex: proven(
        mistypedMatcher,
        narrowMatcher((start) =>
          // eslint-disable-next-line local/no-harness-names -- that agent's own way to start it
          codexSession({
            ...start,
            calls: [`mcp__${REAL_NAME}`],
          }),
        ),
      )(price),
    });
  },
};

describe.concurrent("what a price says is what the program does", () => {
  for (const price of keys(PROOFS)) PROOFS[price](price);
});
