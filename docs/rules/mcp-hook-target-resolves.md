# mcp-hook-target-resolves

Check a `type: "mcp_tool"` **hook action** against the MCP servers the repository
declares. Such an action calls a tool on a connected server and **requires** a
`server` and a `tool`. This rule finds two ways it never runs, and one way it runs
only for some people. `testbud audit` uses the same detector
(`verifyMcpHookTargets` in `src/core/mcp-hook.ts`).

It extends the tool cross-reference to the **hook** surface — sibling of
[`mcp-tool-resolves`](mcp-tool-resolves.md) (a subagent's `mcp__server__tool`) and
[`mcp-config`](mcp-config.md) (a server that can't start).

## What it flags

A plugin called `acme` that declares one server, `github`:

```jsonc
"hooks": {
  "PreToolUse": [{ "matcher": "Bash", "hooks": [
    { "type": "mcp_tool", "server": "plugin:acme:github", "tool": "search" }, // ✓
    { "type": "mcp_tool", "server": "github", "tool": "search" },  // ✗ not its name when it runs
    { "type": "mcp_tool", "server": "plugin:acme:github" },        // ✗ no tool
    { "type": "mcp_tool", "server": "linear", "tool": "create" }   // ⚠ declared nowhere here
  ]}]
}
```

| Finding               | What happens                                                                                               | Costs points |
| --------------------- | ---------------------------------------------------------------------------------------------------------- | ------------ |
| **Incomplete**        | no `server` or no `tool`: it cannot run                                                                    | yes          |
| **Another name**      | the server is declared here but runs under another name; the message gives it                              | yes          |
| **Undeclared server** | the server is declared nowhere here: the hook runs only for people who have it, and testbud cannot see who | no           |

**The name a server runs under.** Claude Code starts a plugin's `github` as
`plugin:acme:github`, and a project's `github` as `github` (measured on 2.1.187 and
2.1.358). So a plugin's hook on the short name does nothing, unless a server
of that name also comes from a project or a user. If the plugin sits in a repository
that declares one, testbud sees it and stays silent.

Silent too: a repository that declares no server at all, the harness's built-in
servers (`ide`), a plugin whose manifest gives no name, and a harness whose adapter
does not say what its servers are called.

A `command`/`http`/`prompt`/`agent` action is ignored. A **matcher** that names a
server (`mcp__server__.*`) is checked by [`hook-matcher`](hook-matcher.md).

## Configuration

```json
{ "rules": { "mcp-hook-target-resolves": "warn" } }
```

### Severity

| Value              | Behavior                                                      |
| ------------------ | ------------------------------------------------------------- |
| `"error"`          | `testbud lint` exits non-zero (2) on an offending hook action |
| `"warn"` (default) | Prints a warning, exits 0                                     |
| `false`            | Skip the check                                                |

**An undeclared server** stays a warning even at `"error"`: `testbud lint` prints ⚠ and does not
fail on it. That holds for an `"error"` you wrote yourself too, because by the time
a rule runs testbud cannot tell yours from the one the `testbud:recommended` preset
sets. `false` still hides it.

## Scope

Hook actions in `.claude/settings.json` and the plugin manifest
(`.claude-plugin/plugin.json`); declared servers read from `.mcp.json` + the
manifest `mcpServers`.

## Why

A hook that calls a server by a name it does not have, or with a field missing, does
nothing, and nobody is told: the author believes the automation runs.

## See also

- [mcp-tool-resolves](mcp-tool-resolves.md) — the same cross-reference for a
  subagent's `tools:`.
- [mcp-config](mcp-config.md) — a declared MCP server that can't _start_.
