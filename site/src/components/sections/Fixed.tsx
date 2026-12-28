import { Section, SectionLink } from "@/components/Section";
import { FixCard } from "@/fixed/FixCard";
import { FIXES, pullUrl } from "@/fixed/fixes";

/** At most two rows of cards on the landing page; `/fixed/` has them all. */
const CARDS = 4;

/** `#fixed`: setup fixes other projects merged, most stars first, one card each. */
export function Fixed() {
  return (
    <Section
      id="fixed"
      title="Setup fixes merged in open source."
      lead="Small fixes we sent to other projects, merged by their maintainers."
    >
      <ul className="grid gap-5 min-[760px]:grid-cols-2">
        {FIXES.merged.slice(0, CARDS).map((f) => (
          <FixCard key={pullUrl(f)} fix={f} />
        ))}
      </ul>
      <p className="mt-8">
        <SectionLink href="./fixed/">All fixes, merged and open →</SectionLink>
      </p>
    </Section>
  );
}
