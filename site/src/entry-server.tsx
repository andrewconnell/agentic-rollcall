import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import { findPage } from "./content/pages";
import type { SiteContent } from "./content/types";

/** Renders the home page, or the text page with this slug, to HTML at build time (tools/prerender.mts); main.tsx hydrates it. */
export function render(content: SiteContent, slug = ""): string {
  const page = findPage(content, slug);
  if (slug && !page) throw new Error(`there is no page "${slug}"`);
  return renderToString(
    <StrictMode>
      <App content={content} page={page} />
    </StrictMode>,
  );
}
