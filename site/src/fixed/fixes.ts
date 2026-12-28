import { ENTRIES, type Entry } from "./entries.ts";
import status from "./status.json";

/**
 * The fixes of `entries.ts` with their status: the one source of the landing page's block and of
 * the `/fixed/` page.
 */

/** `date` is the day a fix was merged or closed, and for an open one the day it was sent. */
interface PullStatus {
  readonly state: "merged" | "open" | "closed";
  readonly date: string;
}

/** The shape of `status.json`: `pulls` by `owner/name#number`, `stars` by `owner/name`. */
export interface Status {
  readonly readAt: string;
  readonly pulls: Readonly<Record<string, PullStatus | undefined>>;
  readonly stars: Readonly<Record<string, number | undefined>>;
}

export interface Fix extends Entry, PullStatus {
  /** GitHub stars of the project on the day the status was read. */
  readonly stars: number;
}

/** The three groups of the page, each by stars, then newest first. */
export interface Groups {
  readonly merged: readonly Fix[];
  readonly open: readonly Fix[];
  readonly closed: readonly Fix[];
}

/** Joins what is written here with what GitHub says; a fix without a status fails the build. */
export function byState(entries: readonly Entry[], read: Status): Groups {
  const fixes = entries.map((e): Fix => {
    const key = `${e.repo}#${String(e.pull)}`;
    const pull = read.pulls[key];
    const stars = read.stars[e.repo];
    if (pull === undefined || stars === undefined)
      throw new Error(
        `status.json has no ${key}: run npm run refresh:fixes --workspace @testbud/site`,
      );
    return { ...e, ...pull, stars };
  });
  const byStars = (state: Fix["state"]): readonly Fix[] =>
    fixes
      .filter((f) => f.state === state)
      .sort((a, b) => b.stars - a.stars || b.date.localeCompare(a.date));
  return {
    merged: byStars("merged"),
    open: byStars("open"),
    closed: byStars("closed"),
  };
}

export const FIXES = byState(ENTRIES, status as Status);
export const STATUS_READ_AT = status.readAt;

/** `131700` as `131.7k`, `383` as `383`: as GitHub prints them. */
export const shortStars = (n: number): string =>
  n < 1000 ? String(n) : `${String(Math.round(n / 100) / 10)}k`;

export const pullUrl = (f: Fix): string =>
  `https://github.com/${f.repo}/pull/${String(f.pull)}`;

/** `2026-09-10` as `Sep 10, 2026`, the same in every time zone. */
export const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
