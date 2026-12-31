/** What the real `copilot` says it loaded, for `../loading-oracle.real-agent.test.ts`. */
import { partition } from "remeda";

import { copilotHas } from "./copilot-offered-skills.test-support.js";
import { lists, type LoadingProbe } from "./loaded-session.test-support.js";
import { PAGE } from "./loading-matrix.test-support.js";

export const copilotLoads: LoadingProbe = {
  ask: async (session) => {
    const { skills, agents } = await copilotHas(session);
    // Its one list has the commands among the skills, by name alone; the matrix
    // names a markdown file that is no skill a page.
    const [commands, own] = partition(skills, (name) => name.startsWith(PAGE));
    return {
      skill: lists(own),
      agent: lists(agents),
      command: lists(commands),
    };
  },
  limits: [],
};
