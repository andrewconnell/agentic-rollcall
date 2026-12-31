// JSON-LD as a page holds it, for the tests of the checks that read it.
export const script = (text: string): string => `<script type="application/ld+json">${text}</script>`;

export const ld = (...nodes: object[]): string =>
  script(JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }));

export const BROKEN = script('{"@type":"Thing",}');
