/**
 * The arguments that keep git out of a submodule, pure: git looks into one
 * under that submodule's own config, with ours dropped, so a program the
 * submodule names would run (#681). The runs are `src/host/git.io.ts`.
 */

const CHOICE = /^--(?:ignore-submodules|recurse-submodules)(?:=|$)/;

const withOption = (
  args: readonly string[],
  option: string,
): readonly string[] => {
  const [subcommand = "", ...rest] = args;
  return [subcommand, option, ...rest.filter((a) => !CHOICE.test(a))];
};

/** `args` so that git goes into no submodule. `add` has no such option (`addWithout`). */
export function outsideSubmodules(args: readonly string[]): readonly string[] {
  switch (args[0]) {
    case "diff-index":
      // Compares the index alone, so it looks into nothing.
      if (args.includes("--cached")) return args;
      return withOption(args, "--ignore-submodules=dirty");
    case "diff":
    case "status":
      return withOption(args, "--ignore-submodules=dirty");
    case "fetch":
      return withOption(args, "--no-recurse-submodules");
    default:
      return args;
  }
}

const GITLINK_ENTRY = /^160000 \S+ \d\t(.*)$/s;

/** The submodules in an `ls-files -s -z` listing; a conflicted path is listed once per side. */
export const gitlinksIn = (listing: Buffer): readonly string[] => [
  ...new Set(
    listing
      .toString("utf-8")
      .split("\0")
      .flatMap((row) => GITLINK_ENTRY.exec(row)?.[1] ?? []),
  ),
];

/** What an `add` asks for: its options, and the pathspec after its `--` (all of the work tree without one). */
export function splitAdd(args: readonly string[]): {
  readonly options: readonly string[];
  readonly pathspec: readonly string[];
} {
  const at = args.indexOf("--");
  return at === -1
    ? { options: args, pathspec: [":/"] }
    : { options: args.slice(0, at), pathspec: args.slice(at + 1) };
}

/** An `add` with `links` (from the top of the work tree) left out. */
export function addWithout(
  args: readonly string[],
  links: readonly string[],
): readonly string[] {
  const { options, pathspec } = splitAdd(args);
  const excluded = links.map((p) => `:(top,exclude,literal)${p}`);
  return [...options, "--", ...pathspec, ...excluded];
}
