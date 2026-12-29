/**
 * What a scan of files needs of Claude Code, and nothing that needs a machine:
 * the browser's door (`src/scan-files.ts`) loads this module and not the whole
 * adapter.
 */
import { claudeCodeDialect } from "./dialect.js";
import { claudeCodeAnswerEffect } from "./hook-answer.js";
import { claudeCodeLayout } from "./layout.js";

export const claudeCodeAsScanned = {
  layout: claudeCodeLayout,
  dialect: claudeCodeDialect,
  answerEffect: claudeCodeAnswerEffect,
} as const;
