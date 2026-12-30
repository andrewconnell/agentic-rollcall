// The page's JSON-LD: one @graph with the WebSite, the WebPage, the
// SoftwareApplication it is about, and the Person who wrote it. A text
// page has the WebSite, a node of its own type and the Person. The
// Person's @id is the one andrewconnell.com uses, so crawlers join the
// two sites' graphs on it.
import type { SiteData, TextPage } from "../content/types.ts";
import { absolute, plainText } from "./urls.ts";

export type JsonLdNode = Record<string, unknown>;

export function buildJsonLd({ content, meta }: SiteData, page?: TextPage): { "@context": string; "@graph": JsonLdNode[] } {
  const { product } = content;
  const ids = {
    website: `${meta.url}#website`,
    webpage: `${meta.url}#webpage`,
    software: `${meta.url}#software`,
    image: `${meta.url}#primaryimage`,
    person: meta.author.id,
  };
  const sameAs = [product.repoUrl, meta.software.npmUrl, meta.software.marketplaceUrl].filter((u): u is string => !!u);

  const person: JsonLdNode = { "@type": "Person", "@id": ids.person, name: meta.author.name, url: meta.author.url };
  const website: JsonLdNode = {
    "@type": "WebSite",
    "@id": ids.website,
    url: meta.url,
    name: product.name,
    description: plainText(product.description),
    inLanguage: meta.language,
    publisher: { "@id": ids.person },
  };
  if (page) {
    const url = absolute(meta.url, `${page.slug}/`);
    const node: JsonLdNode = {
      "@type": page.type,
      "@id": `${url}#webpage`,
      url,
      name: page.title,
      description: page.description,
      inLanguage: meta.language,
      isPartOf: { "@id": ids.website },
      about: { "@id": ids.software },
      author: { "@id": ids.person },
    };
    return { "@context": "https://schema.org", "@graph": [website, node, person] };
  }
  const image: JsonLdNode = {
    "@type": "ImageObject",
    "@id": ids.image,
    url: absolute(meta.url, meta.socialImage.src),
    contentUrl: absolute(meta.url, meta.socialImage.src),
    width: meta.socialImage.width,
    height: meta.socialImage.height,
    caption: meta.socialImage.alt,
  };
  const webpage: JsonLdNode = {
    "@type": "WebPage",
    "@id": ids.webpage,
    url: meta.url,
    name: meta.title,
    description: meta.description,
    inLanguage: meta.language,
    isPartOf: { "@id": ids.website },
    about: { "@id": ids.software },
    mainEntity: { "@id": ids.software },
    primaryImageOfPage: { "@id": ids.image },
    author: { "@id": ids.person },
  };
  const software: JsonLdNode = {
    "@type": "SoftwareApplication",
    "@id": ids.software,
    name: product.name,
    description: plainText(product.description),
    url: meta.url,
    applicationCategory: meta.software.applicationCategory,
    operatingSystem: meta.software.operatingSystem,
    ...(product.version ? { softwareVersion: product.version.replace(/^v/, "") } : {}),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: meta.software.license.href,
    isAccessibleForFree: true,
    author: { "@id": ids.person },
    publisher: { "@id": ids.person },
    image: { "@id": ids.image },
    ...(content.reportTour ? { screenshot: content.reportTour.views.map((view) => absolute(meta.url, view.image.src)) } : {}),
    ...(meta.keywords.length > 0 ? { keywords: meta.keywords.join(", ") } : {}),
    sameAs,
  };
  return { "@context": "https://schema.org", "@graph": [website, webpage, image, software, person] };
}

/** The JSON-LD as a <script> body. `<` is escaped so no value can close the tag. */
export function jsonLdScript(data: SiteData, page?: TextPage): string {
  const json = JSON.stringify(buildJsonLd(data, page), null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${json}\n</script>`;
}
