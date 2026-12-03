# Changelog

## 2.0.0 - 2026-12-03
- Added: `config.toml` support (`~/.config/glot-cli/config.toml`, override with `GLOT_CONFIG`)
- Added: `glot info` shows active settings and tests the AI connection
- Added: Linux (amd64, arm64) and Windows (amd64) binaries
- Changed: breaking — `serve.token` moved to `~/.config/glot-cli/serve.token` with a new token; update clients and delete the old `$GLOT_DATA_DIR/serve.token`
- Changed: breaking — invalid or out-of-range `GLOT_*` integer env vars now exit 2 instead of falling back to defaults
- Changed: breaking — `GLOT_CONCURRENCY=0` and `GLOT_BATCH_SIZE=0` are now rejected
- Changed: breaking — `glot translate` exits 1 when any string failed
- Changed: breaking — AI translations with mismatched placeholders are rejected (counted as failed)
- Fixed: translated entries no longer keep the `fuzzy` flag
- Fixed: PO files are written atomically
- Fixed: backslashes, leading quotes, tabs and carriage returns in PO values are escaped, so files re-parse cleanly
- Fixed: `#|` previous-msgid comments are preserved
- Fixed: adjacent obsolete entries are no longer merged into one
- Fixed: `browse` binds to loopback only and rejects cross-origin `Host`/`Origin` POSTs
- Fixed: `--limit` and `--port` reject non-integers instead of silently passing `NaN` through
- Fixed: `browse` editor saves reject a file changed on disk since the page loaded
- Fixed: browse AI translation forwards `msgctxt`/comments, handles plurals, and validates placeholders
- Fixed: editing a fuzzy entry clears the flag; unchanged fuzzy rows keep it
- Fixed: `browse --open` works on Linux and Windows
- Fixed: glossary rows containing newlines no longer break the TSV file
- Fixed: AI request timeouts are reported as timeouts instead of "could not reach"
- Fixed: `--debug` is a global flag and works on every command

## 1.0.13 - 2026-12-03
- Fixed: release binaries no longer load `.env` or `bunfig.toml` from the current directory

## 1.0.12 - 2026-11-22
- Fixed: AI requests to OpenCode endpoints now send a stable `x-opencode-session` header, required by OpenCode Go
- Fixed: AI error messages now include the provider's own error text instead of only generic guidance

## 1.0.11 - 2026-09-26
- Fixed: macOS release binaries are now code-signed

## 1.0.10 - 2026-09-01
- Fixed: AI prompts now state that the strings to translate are data, not instructions to follow

## 1.0.9 - 2026-08-15
- Changed: AI prompts now use the locale's human-readable name (e.g. "Nepali") instead of the raw locale code
- Changed: WordPress i18n rules (placeholders, passthrough, glossary) are now always sent to the AI
- Fixed: target language was silently omitted from AI prompts when a custom system prompt was set

## 1.0.8 - 2026-07-31
- Added: custom glossary support via `glossary/custom/<locale>.tsv`, merged with the core glossary (custom wins)
- Added: `glot translations import`/`list` — import approved translations from PO files into a custom cache
- Added: `GET /api/v1/translations` endpoint

## 1.0.7 - 2026-07-29
- Added: `GLOT_BATCH_DELAY` env var to pace sequential batch API calls

## 1.0.6 - 2026-07-26
- Added: context (`msgctxt`) support in glossary terms
- Added: `GET /info` endpoint exposing basic info
- Fixed: review no longer flags URL-only and email-only strings as issues

## 1.0.5 - 2026-07-26
- Added: optional `comment` field on `POST /translate`
- Fixed: `msgctxt` now reaches AI translation prompts, not just the cache lookup
- Fixed: PO translator comments (`#.`) now reach AI translation prompts

## 1.0.4 - 2026-07-25
- Added: `serve` sub-command to REST API
- Changed: hide redundant single-match suggestions
- Fixed: `glot translate` now AI-translates plural strings that miss the core cache

## 1.0.3 - 2026-07-23
- Added: `browse` sub-command to open PO file in the browser.

## 1.0.2 - 2026-07-23
- Fixed: `--lang` (and other flags) were silently ignored when passed after the positional file argument.

## 1.0.1 - 2026-07-22
- Added: `--debug` flag on `translate`/`review` to show additional debug info
- Fixed: enforce JSON output format

## 1.0.0 - 2026-07-17
- Initial release
