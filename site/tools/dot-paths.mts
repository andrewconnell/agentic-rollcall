// The Pages upload publishes files whose names start with a dot, because
// /.well-known/ must go live (site-pages.yml, include-hidden-files). This
// finds any other one, so that the build can refuse to ship it.
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** The dot files and dot folders under dist, relative to it, except .well-known at its root. */
export function strayDotPaths(dist: string, under = ""): string[] {
  return readdirSync(join(dist, under), { withFileTypes: true }).flatMap((entry) => {
    const path = under ? `${under}/${entry.name}` : entry.name;
    if (entry.name.startsWith(".") && path !== ".well-known") return [path];
    return entry.isDirectory() ? strayDotPaths(dist, path) : [];
  });
}
