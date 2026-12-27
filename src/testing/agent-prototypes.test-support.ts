/**
 * Test support: the hook half of two agents testbud has no adapter for, each
 * the least layout its files need. They hold the hook ports to agents built
 * differently from the registered ones: hooks in many files, a switch inside
 * one of them, a hook switched off by its name.
 *
 * A prototype goes when its agent's adapter ships: the adapter takes its place
 * in every test that reads it.
 */
import type { PluginLayout } from "../core/layout.js";
import { settingsCodecs } from "../core/settings-codec.js";

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const NOTHING = {
  surfaces: {},
  mcpFiles: [],
  manifests: [],
  pluginRootTokens: [],
  instructionChain: () => ({
    loaded: [],
    unloaded: [],
    imports: [],
    patterns: [],
    redirects: [],
  }),
} as const satisfies Partial<PluginLayout>;

const COPILOT_SETTINGS = ".github/copilot/settings.json";

/** Copilot CLI: every JSON file of a folder holds hooks, and may switch its own off. */
export const copilotPrototype: PluginLayout = {
  ...NOTHING,
  name: "copilot",
  instructionFile: "AGENTS.md",
  owns: { files: [], dirs: [".github/copilot"] },
  settings: {
    repo: [{ path: COPILOT_SETTINGS, codec: settingsCodecs.json }],
  },
  hookFiles: [
    { kind: "folder", dir: ".github/hooks", suffix: ".json", scope: "project" },
  ],
  experimental_hookSwitches: ({ path, settings }) => {
    const key = "disableAllHooks";
    const value = settings[key];
    if (typeof value !== "boolean") return [];
    if (path === COPILOT_SETTINGS) return [{ reach: "all", off: value, key }];
    return value ? [{ reach: "file", key }] : [];
  },
};

/** Gemini CLI: one settings file switches every hook off, or the ones it names. */
export const geminiPrototype: PluginLayout = {
  ...NOTHING,
  name: "gemini",
  instructionFile: "GEMINI.md",
  owns: { files: ["GEMINI.md"], dirs: [".gemini"] },
  settings: {
    repo: [{ path: ".gemini/settings.json", codec: settingsCodecs.json }],
  },
  experimental_hookSwitches: ({ settings: { hooksConfig } }) => {
    if (!isRecord(hooksConfig)) return [];
    const { enabled, disabled } = hooksConfig;
    const named: readonly unknown[] = Array.isArray(disabled) ? disabled : [];
    return [
      ...(typeof enabled === "boolean"
        ? [
            {
              reach: "all" as const,
              off: !enabled,
              key: "hooksConfig.enabled",
            },
          ]
        : []),
      ...named
        .filter((hook) => typeof hook === "string")
        .map((hook) => ({
          reach: "hook" as const,
          hook,
          key: "hooksConfig.disabled",
        })),
    ];
  },
};
