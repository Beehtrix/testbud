# hook-events

Cross-reference each hook's **event name** against the harness event catalog — a
hook registered under a name the platform doesn't define silently **never fires**,
a dead registration no generic JSON linter catches. Same detector `testbud audit`
uses (`verifyHookEvents` / `confidentHookEventIssues` in
`src/core/hook-events.ts`); one detector, two callers, no drift.

## What it flags (high-precision)

Only a **typo** one letter away from a real event:

```jsonc
"hooks": { "PreToolUSe": [ … ] }   // ✗ never fires. Did you mean "PreToolUse"?
```

Any other name testbud does not know is **not** flagged here. The harness may be
newer than testbud, or a framework may run events of its own. `testbud audit`
names it in one ungraded line under the rings, so check the spelling there. Only the canonical
object-keyed-by-event shape is checked; a plugin shipping a hooks **array** (a
non-CC custom format whose events live inside each entry) is skipped entirely.

The real Claude Code events are the ones in
[its hooks reference](https://code.claude.com/docs/en/hooks#hook-events), last
read for testbud on 2026-12-28 (35 events).

## Configuration

```json
{ "rules": { "hook-events": "warn" } }
```

### Severity

| Value              | Behavior                                                 |
| ------------------ | -------------------------------------------------------- |
| `"error"`          | `testbud lint` exits non-zero (2) on a typo'd hook event |
| `"warn"` (default) | Prints a warning, exits 0                                |
| `false`            | Skip the check                                           |

## Scope

Reads the repo's hook configuration (`plugin.json` / `.claude/settings.json` /
`hooks/hooks.json`) via the same loader `scan` uses. A Codex repo's events live
in a different catalog — the check runs against the resolved harness dialect.

## Why

`hooks` is the deterministic-constraints layer of the harness; a hook on a typo'd
event is enforcement that silently does nothing. Catching it at authoring time,
deterministically and for free, is the same cross-reference applied to the hook surface.
