#!/usr/bin/env node
/**
 * mcp-proxy — CLI entry point.
 *
 * A transparent MCP sidecar proxy that intercepts JSON-RPC traffic,
 * analyzes payloads with vurb.ts, and shows the developer exactly
 * what the framework would fix — without changing their code.
 *
 * @example
 * ```bash
 * npx mcp-proxy -- node dist/server.js
 * npx mcp-proxy --quiet -- python mcp_server.py
 * ```
 *
 * @module
 */
import pc from 'picocolors';
import { startProxy } from './proxy.js';
import type { ProxyOptions } from './types.js';

// Re-export public API for programmatic use
export type { ProxyOptions, ToolCallAnalysis, SessionReport, AnalysisFinding, AnalysisCategory } from './types.js';
export { analyzeResponse, extractFields, detectPii, formatBytes, formatNumber } from './analyzers.js';
export { JsonRpcParser, isRequest, isResponse, isToolCallResult, extractTextContent } from './parser.js';
export { renderCallWarning, renderSessionReport } from './reporter.js';
export { startProxy, buildSessionReport } from './proxy.js';

// ─── CLI ──────────────────────────────────────────────────────────

const HELP = `
${pc.bold('mcp-proxy')} — Transparent MCP sidecar interceptor.
Powered by ${pc.cyan('vurb.ts')} — The Express.js for MCP Servers.

${pc.bold('Usage:')}
  npx mcp-proxy [options] -- <command> [args...]

${pc.bold('Options:')}
  --quiet       Only show the session summary, no per-call warnings
  --json        Output analysis as JSON to stderr (for CI/tooling)
  -h, --help    Show this help message

${pc.bold('Examples:')}
  npx mcp-proxy -- node dist/server.js
  npx mcp-proxy -- npx tsx src/server.ts
  npx mcp-proxy --quiet -- python mcp_server.py

${pc.bold('Cursor / Claude Desktop config:')}
  ${pc.dim('{')}
  ${pc.dim('  "mcpServers": {')}
  ${pc.dim('    "my-server": {')}
  ${pc.dim('      "command": "npx",')}
  ${pc.dim('      "args": ["mcp-proxy", "--", "node", "dist/server.js"]')}
  ${pc.dim('    }')}
  ${pc.dim('  }')}
  ${pc.dim('}')}

${pc.bold('Docs:')} ${pc.cyan('https://vurb.vinkius.com')}
`;

async function main(): Promise<void> {
    const argv = process.argv.slice(2);

    // Parse options before the -- separator
    const separatorIndex = argv.indexOf('--');
    const optionArgs = separatorIndex >= 0 ? argv.slice(0, separatorIndex) : argv;
    const commandArgs = separatorIndex >= 0 ? argv.slice(separatorIndex + 1) : [];

    // Help
    if (optionArgs.includes('-h') || optionArgs.includes('--help') || commandArgs.length === 0) {
        process.stderr.write(HELP);
        process.exit(commandArgs.length === 0 && !optionArgs.includes('-h') && !optionArgs.includes('--help') ? 1 : 0);
    }

    // Parse options
    const options: ProxyOptions = {
        quiet: optionArgs.includes('--quiet'),
        json:  optionArgs.includes('--json'),
    };

    // Extract command and its args
    const [command, ...childArgs] = commandArgs;

    if (!command) {
        process.stderr.write(pc.red('Error: No command specified after --\n'));
        process.stderr.write(HELP);
        process.exit(1);
    }

    // Banner
    if (!options.json) {
        process.stderr.write(
            pc.dim(`[MCP PROXY] Intercepting: ${command} ${childArgs.join(' ')}\n`),
        );
    }

    const exitCode = await startProxy(command, childArgs, options);
    process.exit(exitCode);
}

main().catch((err) => {
    process.stderr.write(`[MCP PROXY] Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
});
