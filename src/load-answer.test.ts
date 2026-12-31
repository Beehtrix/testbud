/**
 * An adapter that answers `experimental_load` itself, as one written against
 * the kit would: what the scan makes of the two sessions, and what the
 * conformance kit says of an answer that throws.
 */
import { describe, expect, it } from "vitest";

import { runAdapterConformance } from "./adapter-conformance.js";
import type { HarnessAdapter } from "./core/adapter.js";
import type { Load } from "./core/load.js";
import { mapView } from "./core/map-view.js";
import type { ReadManifest } from "./core/plugin-manifest.js";
import { settingsCodecs } from "./core/settings-codec.js";
import { sessionSkills } from "./read-surfaces.js";
import { FILE, inJson, layout, odd } from "./json-harness.test-support.js";
import { scanOne } from "./testing/scan-one.test-support.js";

const { discover: _own, ...parseOnly } = inJson<"skill">("skills");

const answering = (load: Load): HarnessAdapter => ({
  ...odd,
  layout: {
    ...layout,
    experimental_sources: { skill: parseOnly },
    experimental_load: load,
  },
});

const row = { about: "Reads a pull request for bugs.", text: "Read it." };
const view = mapView(
  {
    "AGENTS.md": "# Hi\n",
    [FILE]: JSON.stringify({
      skills: { review: row, deploy: row, later: row },
    }),
  },
  "/r",
);
const entry = (id: string) => ({ path: FILE, id });

const load: Load = ({ kinds, listed }) =>
  kinds.includes("skill")
    ? {
        project: { ...listed.project, skills: [entry("review")] },
        plugin: {
          ...listed.project,
          skills: [entry("review"), entry("deploy")],
        },
        notLoaded: [
          { surface: "skill", entry: entry("later"), why: "it is a draft" },
        ],
      }
    : listed;

describe("an adapter's own answer", () => {
  // Guards: a skill both sessions have counted twice, or an install's own one lost.
  it("is read once for both sessions, and what neither has is named", () => {
    const report = scanOne(view, answering(load));
    expect(report.skills.map((s) => s.name)).toEqual(["deploy", "review"]);
    expect(report.notLoadedSurfaces).toEqual([
      expect.objectContaining({
        surface: "skill",
        entry: entry("later"),
        why: "it is a draft",
      }),
    ]);
  });

  it("is only asked about the kind being read", () => {
    const asked: (readonly string[])[] = [];
    scanOne(
      view,
      answering(({ kinds, listed }) => {
        asked.push(kinds);
        return listed;
      }),
    );
    expect(new Set(asked.flat())).toEqual(
      new Set(["hook", "skill", "agent", "command", "mcp"]),
    );
    expect(asked.every((kinds) => kinds.length === 1)).toBe(true);
  });
});

/** Refuses every manifest that says so. */
const refusing: ReadManifest = (text) =>
  text.includes("bad")
    ? { kind: "refused", why: "it is bad" }
    : { kind: "read", manifest: {} };

describe("a plugin its harness refuses", () => {
  const PLUGIN = "plugin.json";
  const reported = (text: string) => {
    const adapter = answering(load);
    const asked = {
      ...adapter.layout,
      manifests: [{ path: PLUGIN, codec: settingsCodecs.json }],
      experimental_readManifest: refusing,
    } as const;
    const files = mapView(
      {
        [FILE]: JSON.stringify({ skills: { review: row, deploy: row } }),
        [PLUGIN]: text,
      },
      "/r",
    );
    return scanOne(files, { ...adapter, layout: asked });
  };

  it("brings nothing, and each file only it had says why", () => {
    const report = reported("bad");
    // Guards (P0): the repository's own skill lost with the plugin.
    expect(report.skills.map((s) => s.name)).toEqual(["review"]);
    expect(report.notLoadedSurfaces).toContainEqual(
      expect.objectContaining({
        entry: entry("deploy"),
        why: "the whole plugin is refused for its plugin.json: it is bad",
      }),
    );
  });

  it("is read as before when the manifest is taken", () => {
    expect(reported("good").skills.map((s) => s.name)).toEqual([
      "deploy",
      "review",
    ]);
  });
});

describe("the skills a session in the repository lists", () => {
  // Guards: an installed plugin's skills charged to the repository's own context.
  it("leaves out what only an installed plugin has", () => {
    const { layout: own } = answering(load);
    const listed = sessionSkills({}, { view, layout: own, dialect: {} });
    expect(listed.map((s) => s.dirName)).toEqual(["review"]);
  });
});

describe("conformance", () => {
  const about = (answer: Load) =>
    runAdapterConformance(answering(answer)).failures.filter((f) =>
      /experimental_load|surfaces/.test(f),
    );

  it("accepts a layout whose surfaces come from the answer alone", () => {
    expect(about(load)).toEqual([]);
  });

  it("names a manifest reader that throws", () => {
    const { layout: own, ...rest } = answering(load);
    const throwing: ReadManifest = (text) => ({
      kind: "read",
      manifest: settingsCodecs.json.parse(text),
    });
    const { failures } = runAdapterConformance({
      ...rest,
      layout: { ...own, experimental_readManifest: throwing },
    });
    // Guards: a broken manifest that stops the audit of somebody's repository.
    expect(failures).toContainEqual(
      expect.stringMatching(/experimental_readManifest threw on/),
    );
  });

  it("names one that throws on a file of another shape", () => {
    const said = about(({ repo, listed }) => {
      JSON.parse(repo.read(FILE) ?? "{}");
      return listed;
    });
    expect(said).toContainEqual(
      expect.stringMatching(/experimental_load threw on files holding/),
    );
    expect(said).not.toContainEqual(expect.stringMatching(/empty repository/));
  });
});
