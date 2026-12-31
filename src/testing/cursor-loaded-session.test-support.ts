/** What the real `cursor-agent` says it loaded, for `../loading-oracle.real-agent.test.ts`. */
import { cursorFiles } from "./cursor-offered-skills.test-support.js";
import type {
  AgentSession,
  KnownLimit,
  LoadingProbe,
} from "./loaded-session.test-support.js";
import { NESTED } from "./loading-matrix.test-support.js";

const OWN = "{.cursor,.claude,.agents,.codex}";

const amongRules = (start: KnownLimit["in"], dir = ""): KnownLimit => ({
  in: start,
  surface: "skill",
  files: `${dir}.cursor/rules/**/SKILL.md`,
  is: "loaded, not read",
  why: "a skill among the rules, which nobody writes on purpose: a miss, never a false finding",
});

const atRepositorysRoot = (start: "root" | "loose"): readonly KnownLimit[] => [
  amongRules(start),
  {
    in: start,
    surface: "skill",
    files: `${NESTED}/${OWN}/skills/**/SKILL.md`,
    is: "loaded, not read",
    why: "started at the root, it offers the skills of every folder below; testbud reads one folder at a time",
  },
];

export const cursorLoads: LoadingProbe = {
  ask: async (session: AgentSession) => {
    const { skills, agents } = await cursorFiles(session);
    return {
      skill: { kind: "files", paths: skills },
      agent: { kind: "files", paths: agents },
      command: {
        kind: "does-not-say",
        why: "its context names skills and subagents only",
      },
    };
  },
  limits: [
    ...atRepositorysRoot("root"),
    ...atRepositorysRoot("loose"),
    amongRules("nested", `${NESTED}/`),
    {
      in: "root",
      surface: "skill",
      files: ".{claude,agents,codex}/skills/SKILL.md",
      is: "read, not loaded",
      why: "of skills whose folders have one name it keeps the first, and here each is the skills folder itself",
    },
    ...(["skill", "agent"] as const).map(
      (surface): KnownLimit => ({
        in: "nested",
        surface,
        files: `${OWN}/**`,
        is: "read, not loaded",
        why: "started in a folder, it reads that folder's alone and not the root's; testbud's reading of the root is of a session at the root",
      }),
    ),
  ],
};
