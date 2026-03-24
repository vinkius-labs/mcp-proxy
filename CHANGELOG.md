# Changelog

All notable changes to **@mcp-proxy/intercept** are documented here.

This project follows [Semantic Versioning](https://semver.org/) and
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

---

## [1.0.0] — 2026-03-24

### Added

- **Transparent stdio proxy** — wraps any MCP server command without modifying traffic
- **JSON-RPC streaming parser** with request/response correlation for tool name tracking
- **5 payload analyzers** powered by `@vurb/core`:
  - `payload_size` — Response size measurement with real TOON encoding savings calculation
  - `pii_detected` — 26 sensitive field patterns (passwords, SSN, credit cards, CPF, CNPJ)
  - `field_overflow` — Objects with > 20 fields (raw DB dump detection)
  - `row_overflow` — Unbounded arrays with > 50 items
  - `raw_stringify` — Internal field detection (`_id`, `__v`, `tenant_id`, `created_at`)

- **Terminal renderer** — color-coded per-call warnings and end-of-session summary report, with code snippets, docs links, and `npm install @vurb/core` CTA

- **CLI** with `--quiet` and `--json` modes

- **Programmatic API** — `analyzeResponse()`, `buildSessionReport()`, `JsonRpcParser`, and all analyzers exported for custom tooling

- **62 tests** — full coverage across parser, analyzers, reporter, and session builder

- Full TypeScript, ESM-native, Node.js ≥ 18

---

*Older versions will be listed here as they are released.*
