# Contributing

Bug reports and pull requests are welcome on [GitHub](https://github.com/ernilambar/glot-cli).

## Reporting bugs

- Search existing issues first.
- Include the command you ran, expected vs. actual output, and versions (`glot --version`, `node --version`).
- For PO-file problems, attach a minimal `.po` snippet that reproduces it.

## Development setup

Requires Node.js >= 22.18 and Bun (for building).

```bash
bun install
```

## Tests and quality gate

Run all of these before opening a PR; each must exit 0:

```bash
bunx tsc --noEmit
bun test
bun run build
```

Tests use `node:test` and live in `test/`, mirroring `src/`.

## Code guidelines

- Keep `src/core/` free of `process.env`, printing, and `process.exit`; only `src/cli/` touches env/stdout/exit.
- Tabs for indentation in `.ts` files; use `.ts` extensions in relative imports.
- Strict TypeScript (`erasableSyntaxOnly` is enabled): avoid `enum` and parameter properties.
- Use `GlotValidationError` (exit 2) and `GlotRuntimeError` (exit 1) for errors.
- Make surgical edits; preserve existing comments and conventions.

## Pull requests

1. Fork the repo and create your branch from `main`.
2. Make your changes, add tests where behavior is new, and run the quality gate.
3. Open a pull request with a clear description of what changed and why.
4. Use a plain imperative commit subject (`Add serve endpoint`), not conventional prefixes (`feat:`, `fix:`).

## Manual Testing

Before opening a PR, verify the key commands against a real `.po` file:

```bash
node src/index.ts status path/to/file.po
node src/index.ts translate path/to/file.po --lang ne_NP --limit 1
node src/index.ts review path/to/file.pot
node src/index.ts glossary pull ne_NP
node src/index.ts glossary list
node src/index.ts core pull ne_NP
node src/index.ts core list
node src/index.ts translations import path/to/file.po --lang ne_NP
node src/index.ts translations list
node src/index.ts browse path/to/file.po --no-open  # starts a server; Ctrl+C to stop
node src/index.ts serve  # starts the REST API; Ctrl+C to stop
```
