/**
 * The variables that send git to a repository other than its working
 * directory (git's own list: `git rev-parse --local-env-vars`). Git drops them
 * for a command it starts in another repository, a submodule included, and its
 * hook documentation says the same of any foreign-repository call. So does
 * testbud: a `GIT_DIR` inherited from a git hook would point the call back at
 * the caller's repository.
 */
export const GIT_ROUTING_VARS: readonly string[] = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
];
