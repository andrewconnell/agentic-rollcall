import type { TextPage as TextPageContent } from "../content/types";
import { InlineText } from "./InlineText";
import { Container } from "./primitives";

/** A page of prose, such as /about/: a title, its description and the blocks of its content file. */
export function TextPage({ page }: { page: TextPageContent }) {
  return (
    <Container className="py-16 sm:py-24">
      <article className="max-w-3xl">
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.05]">{page.title}</h1>
        <p className="mt-5 text-lg leading-relaxed text-muted sm:text-xl">{page.description}</p>
        <div className="mt-10 space-y-5 border-t border-border-subtle pt-10 text-base leading-relaxed text-muted sm:text-[17px]">
          {page.blocks.map((block, i) => {
            if (block.kind === "heading") {
              return (
                <h2 key={i} className="pt-5 text-2xl font-semibold tracking-tight text-content">
                  {block.text}
                </h2>
              );
            }
            if (block.kind === "list") {
              return (
                <ul key={i} className="list-disc space-y-2 pl-6">
                  {block.items.map((item) => (
                    <li key={item}>
                      <InlineText text={item} />
                    </li>
                  ))}
                </ul>
              );
            }
            return (
              <p key={i}>
                <InlineText text={block.text} />
              </p>
            );
          })}
        </div>
      </article>
    </Container>
  );
}
