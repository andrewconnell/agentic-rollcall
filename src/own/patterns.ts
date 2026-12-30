// How a caller filters pages by the path of their URL: a regular
// expression between slashes, and anything else a wildcard pattern.

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function wildcard(pattern: string): RegExp {
  // the split keeps the stars, so that each piece is one star, two, or text
  const source = pattern.split(/(\*\*|\*)/).map((piece) => {
    if (piece === '**') return '.*';
    return piece === '*' ? '[^/]*' : literal(piece);
  });
  return new RegExp(`^${source.join('')}$`);
}

/** Throws Error on a regular expression that does not compile. */
export function compilePattern(pattern: string): (path: string) => boolean {
  const isRegExp = pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/');
  const expression = isRegExp ? new RegExp(pattern.slice(1, -1)) : wildcard(pattern);
  return (path) => expression.test(path);
}
