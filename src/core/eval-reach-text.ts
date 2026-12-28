/**
 * The text a lock hashes for the units of an eval file one eval reaches, with
 * the properties that change nothing the run saw taken out. Which units and
 * which properties those are is decided in `src/core/eval-reach.ts`.
 */
import { propertySpans, withoutSpans, type Span } from "./eval-hook-cut.js";
import type { Node } from "./eval-source.js";
import type { Unit } from "./eval-units.js";
import { ts } from "./typescript-lazy.js";

/** What an eval's lock hashes of its file, twice. */
export interface EvalTexts {
  readonly text: string;
  /** `text` as if what it leaves out had never been written: see `hooklessSource`. */
  readonly hookless: string;
}

type Nodes = ReadonlySet<Node>;

/** The text of `unit` with each node of `cut` taken out, and the comma after it. */
function textWithout(unit: Unit, cut: Nodes): string {
  const { node } = unit;
  const text = node.getText();
  const from = node.getStart();
  const own = [...cut]
    .filter((c) => c.pos >= from && c.end <= node.end)
    .sort((a, b) => b.pos - a.pos);
  return own.reduce((out, c) => {
    const rest = out.slice(c.end - from).replace(/^\s*,/u, "");
    return out.slice(0, c.pos - from) + rest;
  }, text);
}

/** The text of `unit` as if the properties of `cut` had never been written in it. */
function textNeverHolding(unit: Unit, cut: Nodes): string {
  const { node } = unit;
  const from = node.getStart();
  const objects = new Set(
    [...cut].map((c) => c.parent).filter(ts.isObjectLiteralExpression),
  );
  const spans = [...objects]
    .filter((o) => o.pos >= from && o.end <= node.end)
    .flatMap((o) => propertySpans(o, (p) => cut.has(p)))
    .map((s): Span => ({ start: s.start - from, end: s.end - from }));
  return withoutSpans(node.getText(), spans);
}

/** The text a lock hashes for `unit`, of which `left` stays. */
function lockedText(unit: Unit, left: string): string {
  const { node } = unit;
  return unit.kind === "import"
    ? JSON.stringify([ts.SyntaxKind[node.kind], left, importText(node)])
    : left;
}

/** Where an import binding comes from, with its attributes. */
function importText(node: Node): string {
  const from = ts.findAncestor(node, ts.isImportDeclaration);
  return from === undefined
    ? ""
    : `${from.moduleSpecifier.getText()} ${from.attributes?.getText() ?? ""}`;
}

/** Both texts of an eval that reaches `part` and leaves out `cut`. */
export function textsOf(part: readonly Unit[], cut: Nodes): EvalTexts {
  const by = (left: (unit: Unit, cut: Nodes) => string): string =>
    JSON.stringify(part.map((u) => lockedText(u, left(u, cut))));
  return { text: by(textWithout), hookless: by(textNeverHolding) };
}
