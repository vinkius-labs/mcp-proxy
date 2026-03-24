/**
 * Terminal reporter — styled diagnostic output for mcp-proxy.
 *
 * Renders per-call analysis warnings and end-of-session summary reports.
 * All output goes to stderr (never stdout — that's the MCP wire).
 *
 * Uses the same visual language as mcp-doctor for brand consistency:
 * ━ thick lines, picocolors severity badges, code snippets.
 * @module
 */
import pc from 'picocolors';
import type { AnalysisFinding, AnalysisSeverity, ToolCallAnalysis, SessionReport } from './types.js';
import { formatBytes, formatNumber } from './analyzers.js';

// ─── Constants ────────────────────────────────────────────────────

const DOCS_BASE = 'https://vurb.vinkius.com';
const NPM_CMD   = 'npm install @vurb/core';
const WIDTH     = 72;
const LINE      = '━'.repeat(WIDTH);
const DIM_LINE  = pc.dim('─'.repeat(WIDTH));

// ─── Severity styling ────────────────────────────────────────────

function severityBadge(severity: AnalysisSeverity): string {
    switch (severity) {
        case 'critical': return pc.bgRed(pc.white(' CRITICAL '));
        case 'warning':  return pc.bgYellow(pc.black(' WARNING  '));
        case 'info':     return pc.bgCyan(pc.white('   INFO   '));
    }
}

function severityColor(severity: AnalysisSeverity): (s: string) => string {
    switch (severity) {
        case 'critical': return pc.red;
        case 'warning':  return pc.yellow;
        case 'info':     return pc.cyan;
    }
}

// ─── Per-call warning renderer ────────────────────────────────────

/**
 * Render a single tool call analysis to a terminal-ready string.
 */
export function renderCallWarning(analysis: ToolCallAnalysis): string {
    if (analysis.findings.length === 0) return '';

    const lines: string[] = [];
    const maxSeverity = getMaxSeverity(analysis.findings);
    const color = severityColor(maxSeverity);

    lines.push('');
    lines.push(pc.bold(color(LINE)));
    lines.push('');
    lines.push(
        `  ${severityBadge(maxSeverity)}  `
        + pc.bold(color(`[MCP PROXY] ${analysis.toolName}`))
        + pc.dim(` — ${formatBytes(analysis.payloadBytes)}, ≈${formatNumber(analysis.estimatedTokens)} tokens`),
    );
    lines.push('');

    for (const finding of analysis.findings) {
        renderFinding(lines, finding);
    }

    // CTA
    lines.push(DIM_LINE);
    lines.push('');
    lines.push(
        `  ${pc.bold('Install:')}   `
        + pc.bold(pc.cyan(`$ ${NPM_CMD}`)),
    );
    lines.push(
        `  ${pc.bold('Docs:   ')}   `
        + pc.cyan(`${DOCS_BASE}${analysis.findings[0]!.docsPath}`),
    );
    lines.push('');
    lines.push(pc.bold(color(LINE)));
    lines.push('');

    return lines.join('\n');
}

function renderFinding(lines: string[], finding: AnalysisFinding): void {
    const color = severityColor(finding.severity);

    lines.push(`  ${severityBadge(finding.severity)}  ${pc.bold(finding.title)}`);
    lines.push('');

    for (const line of finding.detail.split('\n')) {
        lines.push(pc.dim(`    ${line}`));
    }
    lines.push('');

    lines.push(pc.bold(`  The fix — ${pc.cyan(finding.feature)}:`));
    lines.push('');
    for (const line of finding.codeSnippet.split('\n')) {
        if (line.includes('❌')) {
            lines.push(pc.red(`  ${line}`));
        } else if (line.includes('✅')) {
            lines.push(pc.green(`  ${line}`));
        } else if (line.trimStart().startsWith('//')) {
            lines.push(pc.dim(`  ${line}`));
        } else if (line.trim() === '') {
            lines.push('');
        } else {
            lines.push(`  ${pc.cyan(line)}`);
        }
    }
    lines.push('');
}

// ─── Session summary renderer ─────────────────────────────────────

/**
 * Render the end-of-session summary report.
 */
export function renderSessionReport(report: SessionReport): string {
    if (report.totalCalls === 0) return '';

    const lines: string[] = [];
    const hasCritical = report.bySeverity.critical > 0;
    const color = hasCritical ? pc.red : pc.cyan;

    lines.push('');
    lines.push(pc.bold(color(LINE)));
    lines.push('');
    lines.push(
        `  ${pc.bold(color('[MCP PROXY] Session Report'))}  `
        + pc.dim(`(${formatDuration(report.durationMs)})`),
    );
    lines.push('');

    // Stats table
    lines.push(`  ${pc.bold('Calls intercepted:')}  ${report.totalCalls}`);
    lines.push(`  ${pc.bold('Total payload:    ')}  ${formatBytes(report.totalBytes)}`);
    lines.push(`  ${pc.bold('Total tokens:     ')}  ≈${formatNumber(report.totalTokens)}`);
    lines.push('');

    // Findings summary
    if (report.totalFindings > 0) {
        lines.push(`  ${pc.bold('Findings:')}`);
        if (report.bySeverity.critical > 0) {
            lines.push(`    ${pc.red(`● ${report.bySeverity.critical} critical`)}`);
        }
        if (report.bySeverity.warning > 0) {
            lines.push(`    ${pc.yellow(`● ${report.bySeverity.warning} warning`)}`);
        }
        if (report.bySeverity.info > 0) {
            lines.push(`    ${pc.cyan(`● ${report.bySeverity.info} info`)}`);
        }
        lines.push('');
    }

    // PII summary
    if (report.uniquePiiFields.length > 0) {
        lines.push(
            `  ${pc.bgRed(pc.white(' PII '))} ${pc.bold(pc.red(`${report.uniquePiiFields.length} sensitive fields reaching the LLM:`))}`,
        );
        lines.push(pc.red(`    ${report.uniquePiiFields.join(', ')}`));
        lines.push('');
    }

    // CTA
    if (report.totalFindings > 0) {
        lines.push(DIM_LINE);
        lines.push('');
        lines.push(
            `  ${pc.bold('Fix all findings:')} `
            + pc.bold(pc.cyan(`$ ${NPM_CMD}`)),
        );
        lines.push(
            `  ${pc.bold('Quickstart:     ')} `
            + pc.cyan(`${DOCS_BASE}/quickstart-lightspeed`),
        );
        lines.push('');
    } else {
        lines.push(pc.green('  ✓ No findings — your MCP server responses look clean.'));
        lines.push('');
    }

    lines.push(pc.bold(color(LINE)));
    lines.push('');

    return lines.join('\n');
}

/**
 * Render analysis as JSON (for CI/tooling).
 */
export function renderCallJson(analysis: ToolCallAnalysis): string {
    return JSON.stringify(analysis, null, 2);
}

export function renderSessionJson(report: SessionReport): string {
    return JSON.stringify(report, null, 2);
}

// ─── Output helpers ───────────────────────────────────────────────

/**
 * Write to stderr (never stdout).
 */
export function emitToStderr(text: string): void {
    process.stderr.write(text);
}

// ─── Utility ──────────────────────────────────────────────────────

function getMaxSeverity(findings: readonly AnalysisFinding[]): AnalysisSeverity {
    if (findings.some(f => f.severity === 'critical')) return 'critical';
    if (findings.some(f => f.severity === 'warning')) return 'warning';
    return 'info';
}

function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    if (minutes === 0) return `${seconds}s`;
    return `${minutes}m ${seconds % 60}s`;
}
