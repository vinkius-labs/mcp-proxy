---
name: New Analyzer
about: Propose a new payload analyzer for mcp-proxy to detect
title: "analyzer: [SHORT DESCRIPTION]"
labels: ["enhancement", "new-analyzer"]
---

## What Should Be Detected?

Describe the problem in MCP server responses that this analyzer would flag.

## Example Payload

```json
<paste an example response payload that demonstrates the problem>
```

## Why Is This a Problem?

Explain the impact on the LLM / token usage / security / developer experience.

## Recommended Fix

What is the correct vurb.ts approach to solve this?

```typescript
// Code snippet — what the fix looks like
```

## Docs Reference

Link to relevant vurb.ts documentation (if any):

## Checklist

- [ ] The detection is specific enough to avoid false positives
- [ ] The problem is real (observed in production MCP servers)
- [ ] The vurb.ts fix is accurate and tested
