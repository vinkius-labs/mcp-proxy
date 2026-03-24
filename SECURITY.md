# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.x     | ✅ Active  |

Only the latest minor release of the current major version receives security fixes.

---

## Scope

mcp-proxy is a **transparent diagnostic proxy**. It operates as follows:

- Spawns a child process (the MCP server) and pipes stdio through itself
- Parses JSON-RPC messages from the child's stdout to analyze payloads
- Writes diagnostic output exclusively to **`process.stderr`** — never `stdout`
- **Does not modify** the MCP traffic — all bytes pass through untouched
- Does **not** make network requests
- Does **not** read files, environment variables, or secrets
- Does **not** transmit payload data to any external service
- Does **not** persist any data to disk

### Out of Scope

The following are not considered security vulnerabilities in mcp-proxy:

- **Sensitive data in MCP server responses** — mcp-proxy analyzes field names heuristically; it does not extract or store field values
- **PII detection alerts** — these are informational warnings based on field name patterns, not actual data exfiltration
- **Performance overhead** — mcp-proxy is a development/diagnostic tool and adds negligible overhead from JSON parsing
- **Child process security** — mcp-proxy inherits the security properties of the child process you choose to run

---

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Report security issues privately via GitHub's
[Security Advisories](https://github.com/vinkius-labs/mcp-proxy/security/advisories/new)
feature (requires a GitHub account).

Include in your report:
1. A clear description of the vulnerability
2. Steps to reproduce
3. The potential impact (what an attacker could do)
4. Your suggested fix, if any

### Response Timeline

| Stage | Target |
|---|---|
| Initial acknowledgement | Within 48 hours |
| Severity assessment | Within 5 business days |
| Fix developed and tested | Within 30 days (critical), 90 days (others) |
| Public disclosure | After fix is released |

We follow [responsible disclosure](https://en.wikipedia.org/wiki/Responsible_disclosure):
reporters are credited in the release notes unless they request anonymity.

---

## Security Considerations for Users

### Transparent proxy model

mcp-proxy sits between your MCP client and server. While it never modifies
the traffic, it does parse JSON-RPC messages to analyze them. This means:

- **Payload content is parsed in memory** but never logged, stored, or transmitted
- **Field names are inspected** for PII pattern matching (e.g., "password", "ssn") — field values are not extracted
- **Analysis results are written to stderr only** — they are visible in your terminal but not sent anywhere

### JSON output mode

When using `--json`, the analysis output includes metadata such as tool names,
field counts, and detected PII field names (not values). Redirect stderr
carefully in production environments:

```bash
# Safe — file stays on your machine
npx mcp-proxy --json -- node server.js 2> analysis.json

# Caution — do not pipe stderr to external services in production
```

---

## Dependency Security

mcp-proxy has three runtime dependencies:

- [`@vurb/core`](https://www.npmjs.com/package/@vurb/core) — The MCP framework (used for TOON encoding calculations)
- [`@toon-format/toon`](https://www.npmjs.com/package/@toon-format/toon) — Token-optimized encoding library
- [`picocolors`](https://github.com/alexeyraspopov/picocolors) — Zero-dependency terminal coloring library

All dependencies are audited on every release via `npm audit`.

---

*Last updated: March 2026*
