/**
 * Directory-scoped guidance for working in `src/rules/` — the rule layer.
 *
 * The full project rule set is the ROOT `CLAUDE.md` (compiled from
 * `CLAUDE.md.spec.ts`). This nested spec adds what belongs next to the rule
 * modules: what a rule file declares, what it may import, how to add one.
 * Source of truth; `src/rules/CLAUDE.md` is a compiled build artifact
 * (`testbud compile`).
 */
import { instructionFile, guidance } from "../core/spec.js";

export default instructionFile({
  sections: {
    scope: `Working in \`src/rules/\`? This is the RULE layer — testbud' product lint rules as data, outside core like the adapters. A rule is a module \`<id>.ts\` implementing core's \`RuleSpec\` (\`src/core/rule.ts\`); \`groups.ts\` is the group record; \`index.ts\` is the set, which still holds the not-yet-migrated rules as rows (#390). Only a composition root (\`src/cli-main.ts\`, the browser demo's \`runAudit\`, the JSON-Schema build) imports \`index.ts\` and hands the set to core.`,
  },

  rules: {
    "what-a-rule-declares": guidance(
      "A rule module declares its POLICY with `defineRule`: `id`, `group` (a key of `RULE_GROUPS`), decidability `bucket`, `surface`, `defaultSeverity`, `cure`, `summary`, the core `detector` it reports, an `options` Zod schema if it takes options, `findings(scan)` — how each finding reads, off core's `ScanInput` — and `prices`: the keys of `PRICES` (`prices.ts`) its findings may cost, or `free`. A finding names ONE `path`, the file to edit (`related` holds the others), and costs points only when it carries a declared `price`; nothing else can move the grade. An undeclared price, a price the table lacks, and a priced rule in an ungraded group do not compile. The detector itself stays in `src/core/`. A rule imports `../core/` only: never another rule, `index.ts`, `groups.ts`, app code or an adapter (`boundaries` refuses each). A rule spells only its own id, and its colocated `<id>.test.ts` too; any other file takes the id from the module (`local/no-rule-ids`).",
    ),
    "adding-a-rule": guidance(
      "Adding a rule changes three places and no generic file: the module `<id>.ts` (with `<id>.test.ts` beside it), one entry in `RULES` in `index.ts`, and `docs/rules/<id>.md` plus its row in `docs/rules/README.md`. Group membership is the rule's `group` field; presets, `init`'s writes and the audit blocks derive from it. A rule that costs points either shares a price or adds a row to `prices.ts` with its `evidence` (`fact`, `rate` or `todo` with an issue; never invented), and a new price needs its plant in `src/testing/planted-problems.test-support.ts`, or nothing compiles: `src/priced-rule-switch.test.ts` then holds that the finding names its file, costs its points once, and costs nothing when the rule is off or overridden.",
    ),
  },
});
