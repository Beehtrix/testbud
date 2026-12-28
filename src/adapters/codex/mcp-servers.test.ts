/** Which files testbud reads Codex's MCP servers from. */
import { describe, expect, it } from "vitest";

import { mapView } from "../../core/map-view.js";
import { readsAsTabled } from "../../testing/mcp-repositories.test-support.js";
import { scanOne } from "../../testing/scan-one.test-support.js";
import { codexAdapter } from "./adapter.js";
import { codexLayout } from "./layout.js";
import { MCP_REPOSITORIES } from "./mcp-repositories.test-support.js";

describe("the MCP servers of a repository", () => {
  readsAsTabled(codexLayout, MCP_REPOSITORIES);
});

describe("a root .mcp.json in a repository that is no plugin", () => {
  const scan = (text: string) =>
    scanOne(mapView({ ".mcp.json": text }, "/r"), codexAdapter);

  it.each(['{"mcpServers": {"gh": {"command": "x"}}}', "{"])(
    "is left with the reason, and nothing in it is judged: %s",
    (text) => {
      const { mcp, mcpIssues, notLoadedSurfaces = [] } = scan(text);
      // Guards: a defect reported in a file Codex never opens.
      expect({ mcp, mcpIssues }).toEqual({ mcp: false, mcpIssues: [] });
      expect(notLoadedSurfaces.map((n) => [n.surface, n.entry.path])).toEqual([
        ["mcp", ".mcp.json"],
      ]);
    },
  );
});
