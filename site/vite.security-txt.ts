import type { Plugin } from "vite";
import { SITE_ORIGIN } from "./site-pages";

const PATH = ".well-known/security.txt";
const REPO = "https://github.com/zernie/testbud";
const VALID_DAYS = 180;

/**
 * `security.txt` (RFC 9116): where to report a vulnerability privately. `Expires` is required and
 * a reader ignores the file past it, so it is counted from `builtAt`: every deploy renews it.
 */
export function securityTxt(builtAt: Date): string {
  const expires = new Date(builtAt);
  expires.setUTCDate(expires.getUTCDate() + VALID_DAYS);
  return [
    `Contact: ${REPO}/security/advisories/new`,
    `Expires: ${expires.toISOString()}`,
    "Preferred-Languages: en",
    `Canonical: ${SITE_ORIGIN}/${PATH}`,
    `Policy: ${REPO}/blob/main/SECURITY.md`,
    "",
  ].join("\n");
}

/** Emits `.well-known/security.txt` at build. */
export function securityTxtPlugin(): Plugin {
  return {
    name: "testbud-security-txt",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: PATH,
        source: securityTxt(new Date()),
      });
    },
  };
}
