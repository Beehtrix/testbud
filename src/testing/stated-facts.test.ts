import { existsSync } from "node:fs";
import { join } from "node:path";

import { keys } from "remeda";
import { expect, it } from "vitest";

import { ADAPTERS } from "../adapter-registry.js";
import {
  OLDER_FIELDS,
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

  // Guards: a fact claimed and not stated, or a closed hole still listed as open.
  it("are the ones the table calls stated", () => {
    expect(
      FACTS.filter((fact) => STATED_FACTS[fact][name] === "stated"),
    ).toEqual(FACTS.filter((fact) => fields[fact] !== undefined));
  });

  // Guards: "the agent has no such thing", proven by a test that is not there.
  it("are proven absent by a test that exists", () => {
    const tests = FACTS.flatMap((fact) => {
      const cell = STATED_FACTS[fact][name];
      return typeof cell === "object" ? [cell.none] : [];
    });
    expect(tests.filter((by) => !existsSync(join(homeOf(name), by)))).toEqual(
      [],
    );
  });
});

// The list `scripts/check-old-facts-shrink.ts` compares with the base branch.
it("the fields with no row are the older ones", async () => {
  await expect(
    `${JSON.stringify({ "every agent": OLDER_FIELDS }, null, 2)}\n`,
  ).toMatchFileSnapshot("../../test/agent-facts/older-fields.json");
});
