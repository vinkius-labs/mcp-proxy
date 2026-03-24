/**
 * Stdio proxy engine — the core of mcp-proxy.
 *
 * Spawns the child MCP server process, pipes stdio through itself,
 * intercepts JSON-RPC responses to run analyzers, and emits
 * diagnostics to stderr. The proxy is fully transparent — it never
 * modifies the actual MCP data flowing through stdout.
 *
 * @module
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { JsonRpcParser, isRequest, isResponse, isToolCallResult, extractTextContent } from './parser.js';
import { analyzeResponse } from './analyzers.js';
import {
    renderCallWarning,
    renderSessionReport,
    renderCallJson,
    renderSessionJson,
    emitToStderr,
} from './reporter.js';
import type { ProxyOptions, ToolCallAnalysis, SessionReport } from './types.js';

// ─── Proxy ────────────────────────────────────────────────────────

/**
 * Start the transparent MCP proxy.
 *
 * @param command - The command to spawn (e.g. 'node')
 * @param args - Arguments for the command (e.g. ['dist/server.js'])
 * @param options - Proxy options (quiet, json)
 * @returns The exit code of the child process
 */
export async function startProxy(
    command: string,
    args: string[],
    options: ProxyOptions = {},
): Promise<number> {
    const startTime = Date.now();
    const analyses: ToolCallAnalysis[] = [];
    const requestParser = new JsonRpcParser();
    const responseParser = new JsonRpcParser();

    // Spawn the child MCP server
    const child: ChildProcess = spawn(command, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: process.env,
    });

    if (!child.stdin || !child.stdout || !child.stderr) {
        emitToStderr('[MCP PROXY] Failed to open stdio pipes for child process.\n');
        return 1;
    }

    // ── stdin: parent → child (passthrough) ──────────────────────
    // We also parse requests to track tool names for response correlation.
    process.stdin.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        const messages = requestParser.feed(text);

        for (const msg of messages) {
            if (isRequest(msg)) {
                responseParser.trackRequest(msg);
            }
        }

        // Forward untouched
        child.stdin!.write(chunk);
    });

    process.stdin.on('end', () => {
        child.stdin!.end();
    });

    // ── stdout: child → parent (intercept + forward) ─────────────
    child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        const messages = responseParser.feed(text);

        for (const msg of messages) {
            if (isResponse(msg) && isToolCallResult(msg)) {
                const toolName = responseParser.resolveResponse(msg) ?? 'unknown';
                const content = extractTextContent(msg);

                if (content !== null) {
                    const analysis = analyzeResponse(toolName, msg.id, content);
                    analyses.push(analysis);

                    if (analysis.findings.length > 0) {
                        if (options.json) {
                            emitToStderr(renderCallJson(analysis) + '\n');
                        } else if (!options.quiet) {
                            emitToStderr(renderCallWarning(analysis));
                        }
                    }
                }
            } else if (isResponse(msg)) {
                // Non-tool-call response — resolve to clean up tracking
                responseParser.resolveResponse(msg);
            }
        }

        // Forward untouched — the proxy never modifies the MCP wire
        process.stdout.write(chunk);
    });

    // ── stderr: child → parent (passthrough) ─────────────────────
    child.stderr.on('data', (chunk: Buffer) => {
        process.stderr.write(chunk);
    });

    // ── Wait for child to exit ────────────────────────────────────
    const exitCode = await new Promise<number>((resolve) => {
        child.on('close', (code) => {
            // Flush any remaining buffered messages
            const remaining = responseParser.flush();
            for (const msg of remaining) {
                if (isResponse(msg) && isToolCallResult(msg)) {
                    const toolName = responseParser.resolveResponse(msg) ?? 'unknown';
                    const content = extractTextContent(msg);
                    if (content !== null) {
                        const analysis = analyzeResponse(toolName, msg.id, content);
                        analyses.push(analysis);
                    }
                }
            }

            resolve(code ?? 0);
        });

        child.on('error', (err) => {
            emitToStderr(`[MCP PROXY] Failed to start: ${err.message}\n`);
            resolve(1);
        });
    });

    // ── Session report ────────────────────────────────────────────
    if (analyses.length > 0) {
        const report = buildSessionReport(analyses, Date.now() - startTime);

        if (options.json) {
            emitToStderr(renderSessionJson(report) + '\n');
        } else {
            emitToStderr(renderSessionReport(report));
        }
    }

    return exitCode;
}

// ─── Session report builder ───────────────────────────────────────

export function buildSessionReport(
    analyses: readonly ToolCallAnalysis[],
    durationMs: number,
): SessionReport {
    const allPii = new Set<string>();
    let totalBytes = 0;
    let totalTokens = 0;
    let critical = 0;
    let warning = 0;
    let info = 0;

    for (const a of analyses) {
        totalBytes += a.payloadBytes;
        totalTokens += a.estimatedTokens;
        for (const field of a.piiFields) allPii.add(field);
        for (const f of a.findings) {
            switch (f.severity) {
                case 'critical': critical++; break;
                case 'warning':  warning++;  break;
                case 'info':     info++;     break;
            }
        }
    }

    return {
        totalCalls:     analyses.length,
        totalBytes,
        totalTokens,
        totalFindings:  critical + warning + info,
        bySeverity:     { critical, warning, info },
        uniquePiiFields: [...allPii].sort(),
        calls:          analyses,
        durationMs,
    };
}
