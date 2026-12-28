/** Reads the status of the fixes on `/fixed/` from GitHub. No file access: `refresh-fixes.ts` writes. */
import { Option, Schema } from "effect";
import type { Entry } from "../src/fixed/entries.ts";
import type { Status } from "../src/fixed/fixes.ts";

/** The fields used of GitHub's `GET /repos/{owner}/{repo}/pulls/{n}`; the repo comes with it. */
const Pull = Schema.Struct({
  state: Schema.Literals(["open", "closed"]),
  created_at: Schema.String,
  merged_at: Schema.NullOr(Schema.String),
  closed_at: Schema.NullOr(Schema.String),
  base: Schema.Struct({
    repo: Schema.Struct({ stargazers_count: Schema.Number }),
  }),
});

export interface Source {
  readonly fetch: typeof fetch;
  /** Lifts GitHub's anonymous limit of 60 requests an hour. */
  readonly token: string | undefined;
  /** `YYYY-MM-DD`, printed on the page as the day the status was read. */
  readonly today: string;
}

export type ReadAll =
  | { readonly kind: "read"; readonly status: Status }
  | { readonly kind: "failed"; readonly failures: readonly string[] };

type ReadOne =
  | {
      readonly kind: "read";
      readonly pull: Status["pulls"][string];
      readonly stars: number;
    }
  | { readonly kind: "failed"; readonly why: string };

const day = (iso: string): string => iso.slice(0, 10);

function pullStatus(p: typeof Pull.Type): Status["pulls"][string] {
  if (p.merged_at !== null) return { state: "merged", date: day(p.merged_at) };
  return p.state === "open"
    ? { state: "open", date: day(p.created_at) }
    : { state: "closed", date: day(p.closed_at ?? p.created_at) };
}

async function readOne(e: Entry, source: Source): Promise<ReadOne> {
  try {
    const res = await source.fetch(
      `https://api.github.com/repos/${e.repo}/pulls/${String(e.pull)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(source.token ? { Authorization: `Bearer ${source.token}` } : {}),
        },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok)
      return { kind: "failed", why: `GitHub answered ${String(res.status)}` };
    const body = Schema.decodeUnknownOption(Pull)(await res.json());
    return Option.isSome(body)
      ? {
          kind: "read",
          pull: pullStatus(body.value),
          stars: body.value.base.repo.stargazers_count,
        }
      : { kind: "failed", why: "GitHub's answer has an unexpected shape" };
  } catch (err) {
    return {
      kind: "failed",
      why: err instanceof Error ? err.message : String(err),
    };
  }
}

/** The status of every fix, or every reason it could not be read. */
export async function readAll(
  entries: readonly Entry[],
  source: Source,
): Promise<ReadAll> {
  const read = await Promise.all(
    entries.map(async (e) => ({ e, got: await readOne(e, source) })),
  );
  const failures = read.flatMap(({ e, got }) =>
    got.kind === "failed" ? [`${e.repo}#${String(e.pull)}: ${got.why}`] : [],
  );
  if (failures.length > 0) return { kind: "failed", failures };
  const ok = read.flatMap(({ e, got }) =>
    got.kind === "read" ? [{ e, got }] : [],
  );
  return {
    kind: "read",
    status: {
      readAt: source.today,
      pulls: Object.fromEntries(
        ok.map(({ e, got }) => [`${e.repo}#${String(e.pull)}`, got.pull]),
      ),
      stars: Object.fromEntries(ok.map(({ e, got }) => [e.repo, got.stars])),
    },
  };
}
