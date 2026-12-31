# plugin-dir-layout

Flag **surface directories** (`skills/`, `agents/`, `commands/`, `hooks/`) that sit
**inside the manifest directory** (e.g. `.claude-plugin/`) where **nothing loads
them**. A harness looks for them at the plugin root. `testbud audit` uses the same
detector (`src/core/plugin-dir-layout.ts`).

## What it flags

A surface directory found nested inside the manifest dir:

```
✗ .claude-plugin: `skills/` lives inside the `.claude-plugin/` manifest directory
  where the harness can't see it; move `skills/` to the plugin root.
```

Example bad layout — skills are invisible:

```
my-plugin/
├── .claude-plugin/
│   ├── plugin.json          ✓ correct
│   └── skills/              ✗ harness can't see this
│       └── review/
│           └── SKILL.md
```

Correct layout — skills at the plugin root:

```
my-plugin/
├── .claude-plugin/
│   └── plugin.json          ✓
└── skills/                  ✓ harness finds this
    └── review/
        └── SKILL.md
```

## What it leaves alone

A directory there is fine once something names it. Measured on Claude Code 2.1.187
and 2.1.358:

- a marketplace in the repository offers the manifest directory itself as a plugin
  (`"source": "./.claude-plugin"`): that directory is then a plugin's root;
- `plugin.json`, or the plugin's own entry in the marketplace, lists the path
  (`"skills": "./.claude-plugin/skills"`).

testbud does not grade what is in a directory found that way: only the claim that
nothing loads it goes away.

## Why

The harness resolves surface directories (`skills/`, `agents/`, `commands/`,
`hooks/`) relative to the **plugin root** — the directory where the agent is
launched — not relative to the manifest directory. A `skills/` directory nested
inside `.claude-plugin/` that nothing names is never loaded: the agent gets no
skills, hooks never wire up, and there is **no error or warning from the harness**
to explain why. This is the #1 plugin-author mistake in the OSS ecosystem (pain #E1): the
directory structure looks reasonable, every file exists on disk, and yet nothing
works.

`testbud audit` catches this with a pure filesystem check — no model, no key,
offline — before a user ever runs the plugin.

## Configuration

```json
{ "rules": { "plugin-dir-layout": "warn" } }
```

### Severity

| Value              | Behavior                                                           |
| ------------------ | ------------------------------------------------------------------ |
| `"error"`          | `testbud lint` exits non-zero (2) on a misplaced surface directory |
| `"warn"` (default) | Prints a warning, exits 0                                          |
| `false`            | Skip the check                                                     |

Default is **`warn`**. Raise to `"error"` to make a misplaced surface directory a
hard CI failure — it is always a bug, so `"error"` is the recommended setting once
you've confirmed there are no pre-existing violations.

## Scope

Claude Code plugins (`.claude-plugin/plugin.json`) and Codex plugins
(`.codex-plugin/plugin.json`). For Codex the one directory that counts is `skills/`:
its plugins bring no agents or commands. Which directories count, and which manifest
keys may name one, come from the harness's own layout.

## Fix

Move the misplaced directories from inside the manifest directory to the plugin
root:

```bash
# Example: move skills/ out of .claude-plugin/ to the root
mv .claude-plugin/skills ./skills
```

Then recompile (`npx testbud compile`) and rerun `npx testbud audit` to confirm the
rule no longer fires.

## See also

- [hook-script-exists](hook-script-exists.md) — flag a hook whose script file is
  missing on disk (a related class of invisible-surface bug).
- [skill-frontmatter](skill-frontmatter.md) — recommend explicit name + description
  for a reliable skill trigger surface.
- [untested-skill](untested-skill.md) — require a test or eval beside every
  SKILL.md.
