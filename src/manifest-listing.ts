/** The value of one manifest key that lists files, parsed: paths, or entries by name. */
import type { ManifestSurfaceKey } from "./core/layout.js";

/** A manifest key's value, parsed once: a list of paths, or named entries. */
export type Listing =
  | { readonly kind: "paths"; readonly paths: readonly string[] }
  | { readonly kind: "named"; readonly entries: readonly NamedEntry[] };

/** One entry of the object form: a file to read, or the text itself. */
export type NamedEntry =
  | { readonly name: string; readonly source: string }
  | { readonly name: string; readonly content: string };

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** An object-form entry, or nothing when it names neither a source nor content. */
function namedEntry(name: string, spec: unknown): readonly NamedEntry[] {
  if (!isRecord(spec)) return [];
  const { source, content } = spec;
  if (typeof content === "string") return [{ name, content }];
  return typeof source === "string" ? [{ name, source }] : [];
}

/** Parse a key's value: a path, a list of them, or (where allowed) named entries. */
export function parseListing(value: unknown, key: ManifestSurfaceKey): Listing {
  if (key.entries === "file-or-dir" && key.namedObject && isRecord(value))
    return {
      kind: "named",
      entries: Object.entries(value).flatMap(([n, v]) => namedEntry(n, v)),
    };
  const items: readonly unknown[] = Array.isArray(value) ? value : [value];
  return {
    kind: "paths",
    paths: items.filter((v): v is string => typeof v === "string"),
  };
}
