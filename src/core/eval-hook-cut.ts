/**
 * The part of an eval file a lock hashes: its text with the `assert` and
 * `skipIf` of `defineEval({ … })` cut out, since those re-run on a replay.
 * Two cuts: {@link withoutHooks} leaves each hook's comma, and every lock
 * records its hash; {@link hooklessText} is the file as if no hook had been
 * written, so adding a first hook or removing the last one is no change.
 * Read by `src/host/eval-tracked.io.ts`; the rest of the lock's tracked
 * inputs is `src/core/eval-tracked.ts`.
 */
import type TS from "typescript";
import { ts } from "./typescript-lazy.js";

/** Hook keys of a `defineEval` argument: they re-run on a replay, so they are not inputs. */
const HOOK_KEYS = new Set(["assert", "skipIf"]);

/**
 * The eval file's text with the `assert` and `skipIf` properties of its
 * `defineEval({ … })` argument cut out. Those re-run against the replayed
 * report, so editing a threshold must not stale the lock; any other edit, a
 * comment included, does. Read with TypeScript's parser, never a pattern.
 *
 * Its bytes are what every lock already on disk hashed, so they never change.
 */
export function withoutHooks(fileName: string, text: string): string {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const spans = [...hookSpans(sf, sf)].sort((a, b) => b.start - a.start);
  return spans.reduce(
    (out, s) => out.slice(0, s.start) + out.slice(s.end),
    text,
  );
}

/**
 * The eval file's text as if its hooks had never been written: each hook goes
 * with its comma, the comments above it and the one on its own line.
 */
export const hooklessText = (fileName: string, text: string): string =>
  hooklessSource(
    ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true),
    () => true,
  );

/** {@link hooklessText} of a parsed file, taking out only the hooks `leaves` says yes to. */
export const hooklessSource = (
  sf: Readonly<TS.SourceFile>,
  leaves: (hook: Readonly<TS.ObjectLiteralElementLike>) => boolean,
): string =>
  withoutSpans(
    sf.text,
    specsOf(sf, sf).flatMap((spec) =>
      propertySpans(spec, (p) => isHook(p) && leaves(p)),
    ),
  );

/** A stretch of a file's text. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** `text` without `spans`, none of which may overlap. */
export const withoutSpans = (text: string, spans: readonly Span[]): string =>
  [...spans]
    .sort((a, b) => b.start - a.start)
    .reduce((out, s) => out.slice(0, s.start) + out.slice(s.end), text);

/** Where the comments that end the line `at` stands on are over. */
const lineCommentsEnd = (text: string, at: number): number =>
  ts.getTrailingCommentRanges(text, at)?.at(-1)?.end ?? at;

/**
 * What to take out of a file for `object` to read as if the properties `isCut`
 * names had never been written in it. The spans never overlap.
 */
export function propertySpans(
  object: Readonly<TS.ObjectLiteralExpression>,
  isCut: (p: Readonly<TS.ObjectLiteralElementLike>) => boolean,
): readonly Span[] {
  const { text } = object.getSourceFile();
  const { properties } = object;
  // A property starts where the comma before it ends.
  const after = (i: number): number =>
    properties.at(i + 1)?.pos ?? properties.end;
  const cut = properties.flatMap((p, i) =>
    isCut(p)
      ? [
          {
            start: lineCommentsEnd(text, p.pos),
            end: lineCommentsEnd(text, after(i)),
          },
        ]
      : [],
  );
  const kept = properties.map(isCut).lastIndexOf(false);
  const commaLeft =
    kept >= 0 && kept < properties.length - 1 && !properties.hasTrailingComma;
  return commaLeft
    ? [...cut, { start: properties[kept].end, end: after(kept) }]
    : cut;
}

/** The argument of every `defineEval({ … })` in `node`, outside another one's hooks. */
function specsOf(
  node: Readonly<TS.Node>,
  sf: Readonly<TS.SourceFile>,
): readonly TS.ObjectLiteralExpression[] {
  if (ts.isObjectLiteralElementLike(node) && isHookOfSpec(node)) return [];
  const arg = isDefineEvalCall(node) ? node.arguments.at(0) : undefined;
  const own =
    arg !== undefined && ts.isObjectLiteralExpression(arg) ? [arg] : [];
  return [...own, ...node.getChildren(sf).flatMap((c) => specsOf(c, sf))];
}

const isHookOfSpec = (p: Readonly<TS.ObjectLiteralElementLike>): boolean =>
  isHook(p) && isDefineEvalCall(p.parent.parent);

function hookSpans(
  node: Readonly<TS.Node>,
  sf: Readonly<TS.SourceFile>,
): readonly Span[] {
  const own = isDefineEvalCall(node) ? argumentHooks(node, sf) : [];
  return [...own, ...node.getChildren(sf).flatMap((c) => hookSpans(c, sf))];
}

function isDefineEvalCall(node: Readonly<TS.Node>): node is TS.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
  return ts.isIdentifier(name) && name.text === "defineEval";
}

function argumentHooks(
  call: Readonly<TS.CallExpression>,
  sf: Readonly<TS.SourceFile>,
): readonly Span[] {
  const arg = call.arguments.at(0);
  if (arg === undefined || !ts.isObjectLiteralExpression(arg)) return [];
  return arg.properties
    .filter(isHook)
    .map((p) => ({ start: p.getStart(sf), end: p.getEnd() }));
}

/**
 * Whether a property of a `defineEval` argument is its `targets`, whose values
 * each target's lock hashes for itself.
 */
export const isTargets = (p: Readonly<TS.ObjectLiteralElementLike>): boolean =>
  propertyName(p) === "targets";

/** Whether a property of a `defineEval` argument is a hook a replay runs again. */
export const isHook = (p: Readonly<TS.ObjectLiteralElementLike>): boolean =>
  HOOK_KEYS.has(propertyName(p));

function propertyName(p: Readonly<TS.ObjectLiteralElementLike>): string {
  const name = p.name;
  return name !== undefined &&
    (ts.isIdentifier(name) || ts.isStringLiteral(name))
    ? name.text
    : "";
}
