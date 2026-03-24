# Contributing to mcp-proxy

Thank you for your interest in contributing. This document covers everything
you need to know to get started.

---

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [How to Contribute](#how-to-contribute)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [Adding a New Analyzer](#adding-a-new-analyzer)
- [Tests](#tests)
- [Commit Conventions](#commit-conventions)
- [Pull Request Process](#pull-request-process)

---

## Code of Conduct

Be respectful and constructive. Harassment, discrimination, or personal
attacks of any kind will not be tolerated. We follow the spirit of the
[Contributor Covenant](https://www.contributor-covenant.org/).

---

## How to Contribute

### Reporting a bug

Open an issue at [github.com/vinkius-labs/mcp-proxy/issues](https://github.com/vinkius-labs/mcp-proxy/issues).

Include:
- Node.js and npm versions
- The command you used to start the proxy
- The exact output from mcp-proxy's stderr
- What you expected the proxy to detect (or not detect)

### Suggesting a new analyzer

The most valuable contribution is a **new payload analyzer** — a real detection
rule that identifies a problem in MCP server responses. Open an issue with:

1. What the analyzer would detect (specific problem description)
2. The false-positive risk (how specific is the detection?)
3. The recommended vurb.ts fix (with a code snippet)

### Fixing a bug or adding a feature

1. Fork the repository
2. Create a branch: `git checkout -b fix/parser-edge-case` or `feat/new-analyzer`
3. Make your changes (see sections below)
4. Ensure all tests pass and coverage is not reduced
5. Open a pull request

---

## Development Setup

**Requirements:** Node.js ≥ 18, npm ≥ 9

```bash
# Clone and install
git clone https://github.com/vinkius-labs/mcp-proxy.git
cd mcp-proxy
npm install

# Build TypeScript
npm run build

# Run tests
npm test

# Run tests with coverage report
npm run test:coverage

# Watch mode during development
npm run dev
```

---

## Project Structure

```
mcp-proxy/
├── src/
│   ├── index.ts         ← CLI entry point + public API re-exports
│   ├── proxy.ts         ← Core stdio proxy engine (spawn + pipe + analyze)
│   ├── parser.ts        ← JSON-RPC streaming parser with request/response correlation
│   ├── analyzers.ts     ← Payload analyzers (the core detection logic)
│   ├── reporter.ts      ← Terminal output formatting (per-call + session)
│   └── types.ts         ← Shared TypeScript types
├── tests/
│   └── mcp-proxy.test.ts
├── dist/                ← Compiled output (generated, not committed)
├── CHANGELOG.md
├── CONTRIBUTING.md      ← This file
├── SECURITY.md
└── README.md
```

---

## Adding a New Analyzer

All analyzers live in `src/analyzers.ts`. Each analyzer is a function that
takes parsed response data and returns an `AnalysisFinding | null`.

### Analyzer structure

```typescript
/**
 * Detects [problem description].
 */
export function analyzeNewThing(data: unknown): AnalysisFinding | null {
    // Your detection logic here
    if (!detected) return null;

    return {
        category:    'your_category',      // add to AnalysisCategory in types.ts
        severity:    'warning',            // 'critical' | 'warning' | 'info'
        title:       'SHORT TITLE — details',
        detail:      'What the developer is doing wrong and what it costs.',
        feature:     'The vurb.ts feature that fixes this',
        docsPath:    '/docs/the-relevant-page',
        codeSnippet: [
            '  const Presenter = createPresenter(\'Data\')',
            '      .schema({ id: t.string, name: t.string });',
        ].join('\n'),
    };
}
```

### Rules for good analyzers

1. **Minimize false positives** — the detection should be confident, not speculative
2. **Show real numbers** — byte counts, token estimates, field counts add credibility
3. **The code snippet must be real** — use actual vurb.ts API syntax
4. **Map to one feature** — each analyzer should recommend exactly one vurb.ts feature
5. **Wire it into `analyzeResponse()`** — add the call in the aggregate function
6. **Test every analyzer** — add at least 3 test cases per analyzer

---

## Tests

mcp-proxy uses [Vitest](https://vitest.dev/).

```bash
npm test                 # Run all tests once
npm run test:coverage    # Run with coverage report
```

Coverage thresholds (enforced in CI):
- **Lines:** ≥ 85%
- **Functions:** ≥ 85%
- **Branches:** ≥ 80%

When adding a new analyzer, add test cases for:
- At least 2 payloads that should trigger the finding
- 1 payload that should **not** trigger (to prevent false positives)
- Verification that `finding.feature` and `finding.docsPath` are correct

---

## Commit Conventions

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add response latency analyzer
fix: improve JSON-RPC parser buffering edge case
test: add edge case for empty array responses
docs: update contributing guide
chore: bump vitest to 3.1.0
refactor: extract PII patterns into separate module
```

Breaking changes must include `!` after the type:

```
feat!: rename ProxyOptions.quiet to ProxyOptions.silent
```

---

## Pull Request Process

1. **Target `main`** for bug fixes and new analyzers
2. **One concern per PR** — don't mix analyzer additions with refactors
3. **All tests must pass** and coverage must not decrease
4. **Update `CHANGELOG.md`** under `[Unreleased]` with a summary of your change
5. **Build must be clean** — `npm run build` with no TypeScript errors
6. A maintainer will review within a few days

---

Thank you for making mcp-proxy better for every MCP developer.
