/**
 * Shared types for mcp-proxy.
 *
 * Kept minimal and focused — one type per concept.
 * @module
 */

// ─── CLI options ──────────────────────────────────────────────────

export interface ProxyOptions {
    /**
     * Only show the end-of-session summary, suppress per-call warnings.
     * @default false
     */
    readonly quiet?: boolean;

    /**
     * Output analysis as JSON to stderr (for CI/tooling integration).
     * @default false
     */
    readonly json?: boolean;
}

// ─── Analysis categories ──────────────────────────────────────────

/**
 * Each category maps to a specific vurb.ts architectural feature.
 */
export type AnalysisCategory =
    | 'payload_size'       // → Presenter .limit() + TOON Encoding
    | 'pii_detected'       // → .redactPII() on Presenter
    | 'field_overflow'     // → Presenter schema (egress firewall)
    | 'row_overflow'       // → .limit() Cognitive Guardrail
    | 'raw_stringify';     // → Presenter replaces JSON.stringify()

export type AnalysisSeverity = 'critical' | 'warning' | 'info';

// ─── Single analysis finding ──────────────────────────────────────

export interface AnalysisFinding {
    /** Category of the finding — maps to a vurb.ts feature */
    readonly category: AnalysisCategory;
    /** Severity of the finding */
    readonly severity: AnalysisSeverity;
    /** Short description of what was found */
    readonly title: string;
    /** Detailed explanation */
    readonly detail: string;
    /** The vurb.ts feature that solves this */
    readonly feature: string;
    /** Docs link path */
    readonly docsPath: string;
    /** Code snippet showing the fix */
    readonly codeSnippet: string;
}

// ─── Per-call analysis result ─────────────────────────────────────

export interface ToolCallAnalysis {
    /** The tool name (e.g. 'users.list') */
    readonly toolName: string;
    /** JSON-RPC message ID */
    readonly messageId: string | number;
    /** Response payload size in bytes */
    readonly payloadBytes: number;
    /** Estimated token count (~4 chars per token) */
    readonly estimatedTokens: number;
    /** Number of fields in the response */
    readonly fieldCount: number;
    /** Number of rows (if array response) */
    readonly rowCount: number;
    /** Detected PII field names */
    readonly piiFields: readonly string[];
    /** All findings for this call */
    readonly findings: readonly AnalysisFinding[];
    /** Timestamp */
    readonly timestamp: number;
}

// ─── Session report ───────────────────────────────────────────────

export interface SessionReport {
    /** Total tool calls intercepted */
    readonly totalCalls: number;
    /** Total bytes across all responses */
    readonly totalBytes: number;
    /** Total estimated tokens */
    readonly totalTokens: number;
    /** Total findings (all severities) */
    readonly totalFindings: number;
    /** Findings by severity */
    readonly bySeverity: { critical: number; warning: number; info: number };
    /** Unique PII field names detected across all calls */
    readonly uniquePiiFields: readonly string[];
    /** Per-call analyses */
    readonly calls: readonly ToolCallAnalysis[];
    /** Session duration in ms */
    readonly durationMs: number;
}

// ─── JSON-RPC types (minimal subset) ──────────────────────────────

export interface JsonRpcRequest {
    readonly jsonrpc: '2.0';
    readonly id?: string | number;
    readonly method: string;
    readonly params?: unknown;
}

export interface JsonRpcResponse {
    readonly jsonrpc: '2.0';
    readonly id: string | number;
    readonly result?: unknown;
    readonly error?: { code: number; message: string; data?: unknown };
}

export type JsonRpcMessage = JsonRpcRequest | JsonRpcResponse;
