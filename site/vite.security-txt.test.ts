import { expect, it } from "vitest";
import { securityTxt } from "./vite.security-txt";

const field = (text: string, name: string): string[] =>
  text
    .split("\n")
    .filter((line) => line.startsWith(`${name}: `))
    .map((line) => line.slice(name.length + 2));

// Guards: RFC 9116 needs at least one Contact and exactly one Expires, or readers drop the file.
it("has the fields RFC 9116 requires, valid for less than a year from the build", () => {
  const built = new Date("2026-12-28T00:00:00Z");
  const text = securityTxt(built);
  expect(field(text, "Contact")).toHaveLength(1);
  const expires = field(text, "Expires").map((d) => new Date(d).getTime());
  expect(expires).toHaveLength(1);
  const days = expires.map((t) => (t - built.getTime()) / 86_400_000);
  expect(days.every((d) => d > 30 && d < 365)).toBe(true);
});
