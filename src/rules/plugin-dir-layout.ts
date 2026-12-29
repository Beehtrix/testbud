/**
 * `plugin-dir-layout` — a folder of skills, agents or commands inside the
 * plugin's manifest directory, where the harness never looks. See
 * docs/rules/plugin-dir-layout.md.
 */
import { defineRule, type Finding, type ScanInput } from "../core/rule.js";

const findings = (scan: ScanInput): readonly Finding<"plugin-layout">[] =>
  scan.pluginLayoutIssues.map((p) => ({
    kind: "finding",
    path: p.path,
    subject: `${p.dir}/`,
    message: p.message,
    price: "plugin-layout",
    brief: {
      problem: `the harness never loads \`${p.path}\``,
      edit: `move \`${p.dir}/\` to the plugin root`,
    },
    harnesses: p.harnesses,
  }));

export const pluginDirLayout = defineRule({
  id: "plugin-dir-layout",
  group: "nudge",
  bucket: "external-decidable",
  surface: ["plugin"],
  defaultSeverity: "warn",
  cure: "edit",
  summary: "No functional surface dir is nested inside the manifest dir.",
  detector: "pluginDirLayoutIssues",
  upstreamPrevention: "init scaffolds surfaces at the plugin root",
  prices: ["plugin-layout"],
  findings,
});
