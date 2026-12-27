/**
 * The entries no harness loads, in words for a terminal: one line per reason,
 * so forty documents in one folder are one line and not forty.
 */
import { groupBy, map, take, values } from "remeda";

import { labelOf, type NotLoadedSurface } from "./core/read-surface.js";

type Said = Pick<NotLoadedSurface, "surface" | "entry" | "why">;

/** How many entries a line names before it only counts them. */
const NAMED = 3;

const nameOf = ({ entry }: Said): string => labelOf({ key: entry.path, entry });

/** `agent agents/a.md`, or `5 agents (agents/a.md, … and 2 more)`. */
function which(group: readonly [Said, ...Said[]]): string {
  const [{ surface }, ...others] = group;
  const names = take(map(group, nameOf), NAMED).join(", ");
  if (others.length === 0) return `${surface} ${names}`;
  const more = group.length - NAMED;
  const rest = more > 0 ? ` and ${String(more)} more` : "";
  return `${String(group.length)} ${surface}s (${names}${rest})`;
}

/** One line per kind and reason. */
export const notLoadedLines = (left: readonly Said[]): readonly string[] =>
  map(
    values(groupBy(left, ({ surface, why }) => `${surface} ${why}`)),
    (group) => `  · ${which(group)}: ${group[0].why}`,
  );
