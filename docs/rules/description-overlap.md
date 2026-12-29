# description-overlap

Flag two **model-invocable skills whose descriptions are near-identical**. The
model selects a skill by its description; if two are basically the same, the
selector has little to tell them apart by, and the **wrong one may fire** — a
precision collision. This is a **deterministic proxy for a behavioral risk**: it catches a
problem that normally takes an eval with **no model**, reusing the NCD engine in
`src/core/proofs.ts`. Same detector `testbud audit` uses
(`findDescriptionOverlaps` in `src/core/description-overlap.ts`); no other plugin
linter has it.

## Experimental: off by default, never graded

This rule is in the **`experimental`** group: checks testbud ships but has not
measured as reliable enough to grade you on. That two descriptions are alike is a
fact. That the model then runs the wrong skill is a guess, and nobody has measured
how often it is right
([#1453](https://github.com/zernie/testbud/issues/1453)). So:

- it is **off** until you turn it on;
- turned on, its findings print at `warn` in the **"Experimental: doesn't change
  your grade"** block of `audit`, and do not move a category, the score or the
  verdict.

Turn it on for one run:

```bash
npx testbud audit --preset=experimental
npx testbud lint --preset=experimental
```

## What it flags

Two skills whose descriptions differ only cosmetically (a copy-paste with a word
changed) → flagged as a pair. Two skills with **parallel but distinct**
descriptions (`create-issue` vs `create-pr`) are **not** flagged.

```
⚠ skills "review-backend" and "review-frontend" have near-identical descriptions
  (91% alike) — the model can't reliably tell them apart, so the wrong one may
  fire. Differentiate their descriptions.
```

## High-precision calibration

The NCD cutoff is **0.2** (`OVERLAP_NCD_CUTOFF`), set against the mid-2026 sweep:
across **4678** within-plugin skill-description pairs, the most-similar
_legitimately-distinct_ pair (`create-issue` / `create-pr`) sits at NCD **0.25**,
and nothing falls below it. So a cutoff under 0.25 fires only on text that's
essentially identical — never on a parallel-but-distinct pair. **User-invoked**
skills (`disable-model-invocation: true`) are excluded — they're picked by an
explicit command, so they can't collide in the selector.

## Configuration

One rule at a time, for the repository:

```json
{ "rules": { "description-overlap": "warn" } }
```

A pair is reported at its first skill, and that is the path an
[`overrides`](../configuration.md#overrides) entry matches.

### Severity

| Value             | Behavior                                                     |
| ----------------- | ------------------------------------------------------------ |
| `"error"`         | `testbud lint` exits non-zero (2) on a near-duplicate pair   |
| `"warn"`          | Prints a warning, exits 0. What `--preset=experimental` sets |
| `false` (default) | Skip the check                                               |

## Scope

Model-invocable skills with a usable description (frontmatter `description`, else
the first body paragraph) — the same trigger surface `scan` reports.

## Why

Skill _triggering_ is normally the model-gated behavioral column (the `audit`
trigger-rate check / the `triggerRate` eval), which costs tokens. A near-identical
description is the one precision failure you can catch **deterministically and
for free** — a bridge between the deterministic and behavioral columns.

## See also

- [skill-frontmatter](skill-frontmatter.md) — recommends an explicit, reliable
  trigger surface (the description this rule compares).
