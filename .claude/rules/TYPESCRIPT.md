# TypeScript Only

Every file this repo maintains is TypeScript. Git may track no `.js`, `.mjs`, `.cjs` or `.jsx` file except those named in the allowlist at the top of `scripts/typescript-only.mts`. `scripts/typescript-only.test.mts` enforces this under `npm run test:scripts`, which runs on every PR and every push to `main`.

## Tooling and scripts: `.mts` through type stripping

- Write tooling as `.mts` (ESM) or, only when CommonJS is required, `.cts`. Never plain `.ts` for tooling: the root `package.json` sets `"type": "module"` for the action's and CLI's sources, and tooling must not depend on that field, so its extension states its module system.
- Repo tooling stays `.mts` under `scripts/`.
- Run it directly: `node scripts/foo.mts`. Node 24 strips the types; there is no build step and no output file.
- A module that is also a CLI guards its entry point with `if (import.meta.main) main();`, and resolves paths from its own location with `import.meta.dirname`. `import.meta.main` needs Node 24.2+; on 24.0–24.1 it is `undefined`, so a guarded CLI would exit 0 having run nothing. The root `package.json` `engines` field pins that floor.
- Relative imports name the real file: `import { x } from './lib/foo.mts'`.
- Erasable syntax only — no `enum`, `namespace`, constructor parameter properties, or anything else Node cannot strip. `erasableSyntaxOnly` rejects them at type-check time; at run time they fail.
- New tests are `*.test.mts` on `node --test`.
- Type-check: `npm run typecheck:scripts` (`tsconfig.scripts.json`) for `scripts/`; `npm run typecheck` for `src/` and `test/`.

## The action and CLI: committed bundles in `dist/`

Agentic Rollcall is a JavaScript Action (`runs.using: node24`) and a CLI. `scripts/bundle-action.mts` bundles `src/main.ts` into `dist/index.js` and `src/cli.ts` into `dist/cli.js` with esbuild, and both files are committed because they run as is. There is no `tsc` output: `tsconfig.json` is `noEmit` and covers `src`, `test` and `vitest.config.mts`. Relative imports in `src/` and `test/` name the `.ts` file (`import { TOOL } from './main.ts'`). Vitest runs the tests in Node, with coverage over `src/`. The same erasable-syntax rule applies.

CI fails when a committed bundle differs from a fresh build. The bundles are the only files the `ALLOWLIST` in `scripts/typescript-only.mts` is for.

## Typing policy

- `strict: true`, always.
- Data entering from outside — parsed JSON, scanner responses, config files, `process.argv`, `fetch` bodies, environment variables and Action inputs — is typed `unknown` or as a declared interface, and narrowed before use.
- `any` only with an inline `// reason:` comment saying why narrowing is not worth it.
- Add missing `@types/*` packages as devDependencies.

## Exceptions

When a tool genuinely requires a JavaScript file, add an `ALLOWLIST` entry to `scripts/typescript-only.mts` with a `reason` that names the tool and why it cannot take TypeScript. The entry is reviewed in the PR like any other change. The guard also fails on an entry that no longer covers any JavaScript, so delete an entry when its file converts.
