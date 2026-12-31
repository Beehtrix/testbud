import { existsSync } from "node:fs";
import { join } from "node:path";

import { keys, mapValues } from "remeda";
import { expect, it } from "vitest";

import { ADAPTERS } from "../adapter-registry.js";
import {
  answerOf,
  OLDER_FIELDS,
  OLDER_GAPS,
  STATED_FACTS,
  type Fact,
} from "./stated-facts.test-support.js";
import { sharedAgentSuite } from "./harnesses.test-support.js";

const FACTS = keys(STATED_FACTS);

/** Where an agent's own tests are: its adapter's folder, or a prototype's here. */
const homeOf = (agent: string): string =>
  ADAPTERS.some(({ name }) => name === agent)
    ? join(import.meta.dirname, "../adapters", agent)
    : import.meta.dirname;

sharedAgentSuite("the facts its adapter states", (adapter) => {
  const { name, dialect, layout, hookProtocol } = adapter;
  const fields: Partial<Record<Fact, unknown>> = {
    ...dialect,
    ...layout,
    ...hookProtocol,
  };

  // Guards: a fact claimed and not stated, or a gap that was closed and is still on the list.
  it("are the ones the table calls stated", () => {
    expect(FACTS.filter((fact) => answerOf(fact, name) === "stated")).toEqual(
      FACTS.filter((fact) => fields[fact] !== undefined),
    );
  });

  // Guards: "the agent has no such thing", proven by a test that is not there.
  it("are proven absent by a test that exists", () => {
    const tests = FACTS.flatMap((fact) => {
      const cell = answerOf(fact, name);
      return typeof cell === "object" ? [cell.none] : [];
    });
    expect(tests.filter((by) => !existsSync(join(homeOf(name), by)))).toEqual(
      [],
    );
  });
});

// The two lists `scripts/check-old-facts-shrink.ts` compares with the base branch.
it("the gaps nobody has answered for are the older ones", async () => {
  await expect(
    `${JSON.stringify(
      mapValues(OLDER_GAPS, (gaps) => ({ gaps: keys(gaps) })),
      null,
      2,
    )}\n`,
  ).toMatchFileSnapshot("../../test/agent-facts/older-gaps.json");
});
it("the fields with no row are the older ones", async () => {
  await expect(
    `${JSON.stringify({ "every agent": OLDER_FIELDS }, null, 2)}\n`,
  ).toMatchFileSnapshot("../../test/agent-facts/older-fields.json");
});
