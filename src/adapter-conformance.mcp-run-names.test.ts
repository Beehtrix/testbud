/**
 * The conformance kit's check of `HarnessDialect.experimental_mcpRunNames`
 * (#1648): every registered adapter passes, and names that no session could
 * give, or that carry no evidence, are reported.
 */
import { expect, test } from "vitest";
import { runAdapterConformance } from "./adapter-conformance.js";
import type { HarnessAdapter } from "./core/adapter.js";
import { sharedSuite } from "./testing/harnesses.test-support.js";

const failuresOf = (adapter: HarnessAdapter): readonly string[] =>
  runAdapterConformance(adapter).failures.filter((f) =>
    f.startsWith("dialect.experimental_mcpRunNames"),
  );

sharedSuite("a dialect's names for MCP servers (#1648)", (adapter) => {
  test("the registered adapter passes, and one name for every server does not", () => {
    expect(failuresOf(adapter)).toEqual([]);
    const experimental_mcpRunNames = {
      pluginServer: () => "same",
      inToolName: (name: string) => name,
      capturedFrom: " ",
    };
    expect(
      failuresOf({
        ...adapter,
        dialect: { ...adapter.dialect, experimental_mcpRunNames },
      }),
    ).toHaveLength(2);
  });
});
