/**
 * Repositories that declare MCP servers, and which file each session starts
 * each server from. One table per harness, held twice: to testbud's reading (a
 * unit test) and to the real program (a `.binary.test.ts`).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { mapToObj } from "remeda";
import { expect, it } from "vitest";

import type { PluginLayout } from "../core/layout.js";
import { mapView } from "../core/map-view.js";
import { declaredMcpServers } from "../mcp-sources.js";

/** The file each server starts from, by server name. */
export type StartedFrom = Readonly<Record<string, string>>;

/** The servers `names` as the file at `from` writes them. */
export type ServersOf = (
  from: string,
  ...names: readonly string[]
) => Readonly<Record<string, object>>;

export interface McpRepository {
  readonly files: (servers: ServersOf) => Readonly<Record<string, string>>;
  readonly project: StartedFrom;
  /** Absent: the repository is no plugin. */
  readonly plugin?: StartedFrom;
  /** The files testbud says it could not follow. */
  readonly unread?: readonly string[];
  readonly notLoaded?: readonly string[];
}

/** Servers that run `script`, given the file and the server's name. */
export const serversRunning =
  (script: (from: string, name: string) => string): ServersOf =>
  (from, ...names) =>
    mapToObj(names, (name) => [
      name,
      { command: "sh", args: ["-c", script(from, name)] },
    ]);

/** Writes the repository's files below `dir`. */
export function layDown(
  dir: string,
  files: Readonly<Record<string, string>>,
): void {
  Object.entries(files).forEach(([path, text]) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  });
}

/** One test per repository: testbud reads what the table says. */
export function readsAsTabled(
  layout: PluginLayout,
  repositories: Readonly<Record<string, McpRepository>>,
): void {
  it.each(Object.entries(repositories))("%s", (_, repository) => {
    const files = repository.files(serversRunning(() => "true"));
    const got = declaredMcpServers(mapView(files, "/r"), layout);
    // Guards: a server somebody has, called undeclared; or the file it does not
    // start from, named in a finding.
    expect(got.declaredIn).toEqual({
      ...repository.project,
      ...repository.plugin,
    });
    expect(got.unread.map((u) => u.file)).toEqual(repository.unread ?? []);
    expect(got.notLoaded.map((n) => n.entry.path)).toEqual(
      repository.notLoaded ?? [],
    );
  });
}
