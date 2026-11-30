# erudit

Online Erudit (Russian Scrabble-like game) for two players. Read README.md for the stack and layout.

## Code rules

- Node 26 runs `.ts` directly: erasable syntax only (no enums, namespaces, parameter properties),
  `import type` for types, `.ts` extensions in relative imports. `tsc` only type-checks.
- Folder boundaries are enforced by `import-x/no-restricted-paths` in `eslint.config.js`.
  `src/game`, `src/views`, `src/utils` and `src/types` are pure and shared with the browser
  client: no Node APIs there.
- Types live in `src/types/`, mirroring the folders. Enums are forbidden: use
  `const X = [...] as const; type X = (typeof X)[number]`.
- API handlers are auto-loaded from `src/api/` (default export, optional `method`), pages from
  `src/pages/` (`url` + default export). The game state is authoritative on the server; the
  client only previews.
- Before finishing: `npm run lint`, `npm test`, `npm run test:e2e`, and check the change in a
  real browser with two players.
- The repository is public: no secrets, hostnames, IPs or server details in committed files.
- Commit messages in English.
