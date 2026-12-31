/**
 * What a plugin's manifest says, read in one place.
 *
 * A harness may refuse a manifest whole: one bad value in it, and the plugin
 * brings nothing, its good files included. So a reader never gets a manifest's
 * value without the harness having taken it: {@link pluginManifest} is the only
 * way to one, and only its `read` answer holds it.
 *
 * Pure over the injected read.
 */
import type { PluginLayout } from "./layout.js";

/**
 * What a harness makes of the text of a plugin manifest.
 *
 * @beta
 */
export type ManifestRead =
  | {
      readonly kind: "read";
      readonly manifest: Readonly<Record<string, unknown>>;
    }
  /** The harness loads nothing of the plugin. `why`: what is wrong, as one clause. */
  | { readonly kind: "refused"; readonly why: string };

/**
 * Reads a manifest as the harness does. Refuse only what the harness was seen
 * to refuse: a plugin wrongly called refused is not checked at all.
 *
 * @beta
 */
export type ReadManifest = (text: string) => ManifestRead;

/** The manifest of the plugin in one folder; `path` is inside that folder. */
export type PluginManifest =
  | { readonly kind: "none" }
  | (ManifestRead & { readonly path: string });

type ManifestFile = PluginLayout["manifests"][number];

/**
 * One manifest's text. A reader that throws has not said the harness refuses it,
 * so what it says is nothing, as of one that does not parse.
 */
function readOf(
  { codec }: ManifestFile,
  text: string,
  read: PluginLayout["experimental_readManifest"],
): ManifestRead {
  try {
    return typeof read === "function"
      ? read(text)
      : { kind: "read", manifest: codec.parse(text) };
  } catch {
    return { kind: "read", manifest: {} };
  }
}

/** The manifest of the plugin whose files `textAt` reads: the first the layout names that is there. */
export function pluginManifest(
  layout: PluginLayout,
  textAt: (path: string) => string | null,
): PluginManifest {
  const read = layout.experimental_readManifest;
  const [first] = layout.manifests.flatMap((file) => {
    const text = textAt(file.path);
    if (text === null) return [];
    return [{ ...readOf(file, text, read), path: file.path }];
  });
  return first ?? { kind: "none" };
}

/** Why a file of a refused plugin does not load. */
export const refusalOf = ({
  path,
  why,
}: Extract<PluginManifest, { kind: "refused" }>): string =>
  `the whole plugin is refused for its ${path}: ${why}`;
