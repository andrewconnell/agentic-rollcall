// The `Link` header, as RFC 8288 writes it.

export interface HeaderLink { target: string; rels: string[]; type: string }   // rels and type in lower case; '' for no type

/** The links of a `Link` header's value, in order. A part without `<...>` is left out. */
export function readLinkHeader(value: string): HeaderLink[] {
  const links: HeaderLink[] = [];
  let at = 0;
  // what the pattern takes here, which can be nothing
  const take = (pattern: RegExp): string => {
    pattern.lastIndex = at;
    const taken = pattern.exec(value)![0];
    at += taken.length;
    return taken;
  };
  while (at < value.length) {
    take(/[\s,;]*/y);
    let target: string | null = null;
    if (value[at] === '<') {
      const end = value.indexOf('>', at);
      if (end === -1) break;
      target = value.slice(at + 1, end).trim();
      at = end + 1;
    }
    const parameters = new Map<string, string>();
    // up to the comma that ends the link
    while (at < value.length && value[at] !== ',') {
      const name = take(/[^=;,"]*/y).trim().toLowerCase();
      let given = '';
      if (value[at] === '=') {
        at += 1;
        take(/\s*/y);
      }
      if (value[at] === '"') {
        // to the end of the header when the quote never ends
        given = take(/"(?:[^"\\]|\\[^])*(?:"|\\?$)/y).replace(/^"|"$/g, '').replace(/\\([^])/g, '$1');
        take(/[^;,]*/y);
      } else {
        given = take(/[^;,]*/y).trim();
      }
      if (!parameters.has(name)) parameters.set(name, given);   // only the first counts
      if (value[at] === ';') at += 1;
    }
    if (target === null) continue;
    links.push({
      target,
      rels: (parameters.get('rel') ?? '').toLowerCase().split(/\s+/).filter((rel) => rel !== ''),
      type: (parameters.get('type') ?? '').toLowerCase(),
    });
  }
  return links;
}
