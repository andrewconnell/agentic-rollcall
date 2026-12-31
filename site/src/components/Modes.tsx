import type { ModesSection } from "../content/types";
import { Icon } from "./Icon";
import { InlineText } from "./InlineText";
import { Container, SectionHeading } from "./primitives";

export const MODES_ID = "modes";

export function Modes({ section }: { section: ModesSection }) {
  return (
    <section id={MODES_ID} aria-labelledby={`${MODES_ID}-title`} className="py-20 sm:py-28">
      <Container>
        <SectionHeading id={MODES_ID} section={section} />
        <ul className="mt-14 grid gap-4 md:grid-cols-2">
          {section.items.map((item) => (
            <li key={item.title} className="rounded-2xl border border-border-subtle bg-card p-6 sm:p-8">
              {item.icon && (
                <span className="mb-5 flex size-11 items-center justify-center rounded-xl bg-chip text-accent">
                  <Icon name={item.icon} className="size-5.5" />
                </span>
              )}
              <h3 className="text-xl font-semibold tracking-tight">{item.title}</h3>
              <p className="mt-3 leading-relaxed text-muted">
                <InlineText text={item.text} />
              </p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
