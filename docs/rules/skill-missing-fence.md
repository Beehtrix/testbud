# skill-missing-fence

Flag a **SKILL.md** that begins with **frontmatter-looking keys** (`name:`,
`description:`, `allowed-tools:`, etc.) but is **missing the opening `---` fence**.
Without the fence, every agent reads the header as plain body text, so **none of
its fields apply**: no description, no `allowed-tools`, no
`disable-model-invocation`. Whether the model is still offered the skill depends
on the agent:

| Agent       | What the model is offered                                | `audit`                 |
| ----------- | -------------------------------------------------------- | ----------------------- |
| Claude Code | the skill, with the file's first line as its description | −10 points              |
| Codex       | nothing: the skill is left out                           | −10, grade capped at 89 |
| OpenCode    | nothing: the skill is left out                           | −10, grade capped at 89 |

Measured on Claude Code 2.1.187 and 2.1.358, Codex 0.153.0 and 0.180.0, and
OpenCode 1.19.6 (2026-12-28). CI asks the first two again on every run.

## What it flags

A SKILL.md whose **first meaningful line** matches a known frontmatter key at
column 0 but is not preceded by a `---` fence:

```
✗ my-skill: frontmatter key "name" on line 1 is missing the opening ---
  fence — the header is read as body text, so none of its fields apply. Wrap
  the metadata block in --- … ---.
```

A "known frontmatter key" is any member of the explicit whitelist:

| Key                        | Purpose                                         |
| -------------------------- | ----------------------------------------------- |
| `name`                     | Skill name shown to the model                   |
| `description`              | Description used for model-invocation selection |
| `allowed-tools` / `tools`  | Tool allow-list for the skill                   |
| `model`                    | Model override                                  |
| `color`                    | Display colour                                  |
| `disable-model-invocation` | Opt out of model-invocable trigger              |
| `argument-hint`            | Argument hint for user-invocable skills         |
| `version`                  | Skill schema version                            |
| `license`                  | Licence declaration                             |
| `metadata`                 | Arbitrary metadata block                        |

## High-precision (FP-safe)

By the same don't-cry-wolf discipline as `skill-resource-resolves` and
`subagent-tool-contract`, the detector flags **only** what is unambiguous:

- It inspects only the **first non-blank, non-comment line**. A known key buried
  in the body is never flagged.
- A line that is not in the explicit whitelist above is **silently skipped** —
  `Usage: run the thing`, `Note: something`, `Author: Jane Doe` are all prose
  and produce no finding.
- A first line starting with `#`, `>`, `-`, `*`, `` ` ``, `<`, or a digit
  followed by `.` is **immediately** classified as markdown structure and
  skipped.
- A leading UTF-8 BOM and any number of blank lines are stripped before the
  check.
- A leading **testbud integrity comment** (`<!-- testbud:… -->`) is skipped so
  that a compiled skill with the comment on line 1 and `name:` on line 2 is
  still caught.

The detector prefers **missing a real finding over a false positive** — a noisy
fence check would teach users to ignore it.

## Configuration

```json
{ "rules": { "skill-missing-fence": "warn" } }
```

### Severity

| Value              | Behaviour                                            |
| ------------------ | ---------------------------------------------------- |
| `"error"`          | `testbud lint` exits non-zero (2) on a missing fence |
| `"warn"` (default) | Prints a warning, exits 0 (don't-cry-wolf rollout)   |
| `false`            | Skip the check                                       |

Default is **`warn`** during rollout; raise to `"error"` to gate CI once you are
confident the check is clean on your skill set.

## Scope

Skills (`skills/*/SKILL.md`) — every harness has skills, so this rule is **not**
capability-gated. The check is a pure string analysis: no filesystem access, no
model, no key required.

## Why

The YAML frontmatter block in a SKILL.md depends on the opening `---` fence to
be parsed by the harness. Without it, the harness sees the entire file as a
freeform markdown body:

- The **description** is lost. Claude Code shows the model the file's first line
  instead (`name: my-skill`), which says nothing about when to use it. Codex and
  OpenCode leave the skill out of the list.
- The **tool list** is never applied.
- **`disable-model-invocation: true` is never applied**: in Claude Code the model
  can start a skill you kept for yourself.

The mistake is easy to make when copy-pasting a snippet or when an editor
auto-strips leading `---` lines. testbud catches it before the skill is ever
deployed.

## Fix

Wrap the metadata block in a YAML fence:

```yaml
---
name: My Skill
description: Does things efficiently.
allowed-tools:
  - Read
  - Bash
---
## Instructions

Do the thing.
```

## See also

- [skill-frontmatter](skill-frontmatter.md) — recommends explicit `name` +
  `description` so a skill has a reliable trigger surface.
- [skill-resource-resolves](skill-resource-resolves.md) — checks that bundled
  files referenced in the SKILL.md body exist on disk.
- [subagent-frontmatter](subagent-frontmatter.md) — the equivalent check for
  subagent (agent) frontmatter fields.
