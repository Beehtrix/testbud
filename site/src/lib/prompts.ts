/**
 * The sentence a visitor pastes to their agent instead of typing the command. The
 * README's Quick start and docs/audit.md show the same words; `prompts.browser.test.ts`
 * holds the three together.
 */
export const AUDIT_PROMPT =
  "Run `npx testbud@latest audit --no-open` in this repo and explain the three most important problems in plain words, with a fix for each. Don't change any files until I say so.";
