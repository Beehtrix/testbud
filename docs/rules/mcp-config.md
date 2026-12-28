# mcp-config

Flag a declared **MCP server** that can't start. Every server entry must say how
to reach it — a `command` (a stdio server) **or** a `url` (an http/sse server).
An entry with neither is malformed: the server silently never comes up and the
tools it was meant to provide are missing. Same detector `testbud audit` uses
(`serverIssues` in `src/core/mcp-config.ts`); one detector, two callers.

## What it flags

```jsonc
"mcpServers": {
  "good":   { "command": "node", "args": ["server.js"] }, // ✓ stdio
  "remote": { "url": "https://example.com/sse" },          // ✓ http/sse
  "broken": { "args": ["x"] }                              // ✗ no command/url — can't start
}
```

FP-safe: the command-or-url requirement is unambiguous (not a catalog that could
be incomplete), so every offending entry is a real defect.

It also flags a config file that does not parse. Before, such a file read as "no
servers", so every check that needs the server list passed silently:

```text
⚠ [mcp-config] .mcp.json does not parse (Expected double-quoted property name in JSON at position 40 (line 1 column 41)): its MCP servers were not read.
```

While the file does not parse, the checks that ask "is this server declared?"
(`mcp-tool-resolves`, `mcp-hook-target-resolves`) stay silent instead of blaming
the servers the file hides.

Each file is read in the format its harness reads it in, so a valid file is
never called broken. A plugin manifest may also name a file of servers instead
of the servers themselves; testbud does not follow it, and reports nothing.

## Configuration

```json
{ "rules": { "mcp-config": "warn" } }
```

### Severity

| Value              | Behavior                                                   |
| ------------------ | ---------------------------------------------------------- |
| `"error"`          | `testbud lint` exits non-zero (2) on an unstartable server |
| `"warn"` (default) | Prints a warning, exits 0                                  |
| `false`            | Skip the check                                             |

## Scope

Reads the files the harness starts servers from. They differ between a session in
the repository and one with the repository installed as a plugin:

| Harness     | In the repository                                               | Installed as a plugin                                                                                   |
| ----------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Claude Code | `.mcp.json` (`mcpServers`)                                      | what `mcpServers` in `.claude-plugin/plugin.json` holds or names (`"./servers.json"`), then `.mcp.json` |
| Codex       | `.codex/config.toml` (`[mcp_servers]`)                          | what `mcpServers` in `.codex-plugin/plugin.json` holds or names; `.mcp.json` when it says nothing       |
| OpenCode    | `opencode.json` and its `.jsonc` and `.opencode/` forms (`mcp`) | OpenCode has no plugin manifest                                                                         |

A name declared in two files is judged once, in the first file that has it, the
plugin's before the repository's. A plugin's file may hold the servers without the
`mcpServers` key.

A root `mcp.json` beside an [Agent Plugins](https://agent-plugins.org)
`plugin.json` is read last. Claude Code does not read it, but other clients do.

In a settings file, such as `.codex/config.toml`, an entry with neither a
`command` nor a `url` is not reported: `enabled = false` alone changes a server
from the user's own settings, which testbud does not read.

A file that is there but does not parse is reported too, and no server is then
called undeclared.

## Why

An MCP server is how a plugin extends the agent's tools; a misconfigured one is a
silent capability gap. Catching an unstartable server deterministically, before
it ships, is the same verification applied to the MCP surface.
