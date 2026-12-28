/**
 * The skills the real `claude` offers the model, off the first request it
 * sends: one `- <name>: <text>` line each. The `init` line is not the place to
 * ask: it leaves out every skill with no description of its own, and the model
 * is offered those too (2.1.187 and 2.1.358, 2026-12-28).
 */
import { runHarnessTestWith } from "../../harness-test.js";
import { worldHost } from "../../host/world-host.io.js";
import type { SkillOffer } from "../../testing/loaded-session.test-support.js";
import { claudeCode } from "./harness.js";

const NAME = /^- ([\w-]+):/;

export const claudeOffers: SkillOffer = async ({ files }) => {
  await using run = await runHarnessTestWith(worldHost, claudeCode(), {
    project: { files },
    prompt: "hi",
    model: [{ text: "done" }],
    timeoutMs: 60_000,
    sandbox: { dangerouslyUnsandboxed: "a fixture this test wrote" },
  });
  const first = run.modelRequests.find((q) => q.sideChannel !== true);
  return [first?.system ?? "", ...(first?.messages ?? []).map((m) => m.text)]
    .flatMap((text) => text.split("\n"))
    .flatMap((line) => NAME.exec(line)?.[1] ?? []);
};
