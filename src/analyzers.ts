/**
 * Payload analyzers — the intelligence layer of mcp-proxy.
 *
 * Each analyzer inspects a tool/call response and returns findings
 * with precise vurb.ts prescriptions. The analyzers use @vurb/core's
 * TOON encoding to calculate real savings figures.
 *
 * @module
 */
import { encode } from '@toon-format/toon';
import type { AnalysisFinding, ToolCallAnalysis } from './types.js';

// ─── PII field patterns ───────────────────────────────────────────

const PII_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
    { pattern: /^password/i,                label: 'password' },
    { pattern: /password.?hash/i,           label: 'password_hash' },
    { pattern: /^ssn$/i,                    label: 'ssn' },
    { pattern: /social.?security/i,         label: 'social_security' },
    { pattern: /credit.?card/i,             label: 'credit_card' },
    { pattern: /card.?number/i,             label: 'card_number' },
    { pattern: /^cvv$/i,                    label: 'cvv' },
    { pattern: /secret/i,                   label: 'secret' },
    { pattern: /api.?key/i,                 label: 'api_key' },
    { pattern: /private.?key/i,             label: 'private_key' },
    { pattern: /^token$/i,                  label: 'token' },
    { pattern: /access.?token/i,            label: 'access_token' },
    { pattern: /refresh.?token/i,           label: 'refresh_token' },
    { pattern: /^phone$/i,                  label: 'phone' },
    { pattern: /phone.?number/i,            label: 'phone_number' },
    { pattern: /date.?of.?birth/i,          label: 'date_of_birth' },
    { pattern: /^dob$/i,                    label: 'dob' },
    { pattern: /driver.?license/i,          label: 'driver_license' },
    { pattern: /passport.?number/i,         label: 'passport_number' },
    { pattern: /bank.?account/i,            label: 'bank_account' },
    { pattern: /routing.?number/i,          label: 'routing_number' },
    { pattern: /^salary$/i,                 label: 'salary' },
    { pattern: /tax.?id/i,                  label: 'tax_id' },
    { pattern: /^cpf$/i,                    label: 'cpf' },
    { pattern: /^cnpj$/i,                   label: 'cnpj' },
    { pattern: /^rg$/i,                     label: 'rg' },
];

/**
 * Internal field names that suggest a raw DB dump (no Presenter schema).
 */
const INTERNAL_FIELD_PATTERNS: readonly RegExp[] = [
    /^_id$/,
    /^__v$/,
    /^__proto__$/,
    /^tenant.?id$/i,
    /^created.?at$/i,
    /^updated.?at$/i,
    /^deleted.?at$/i,
    /^password.?hash$/i,
    /^internal.?/i,
    /^_.*_$/,              // _underscore_wrapped_ convention
    /^stripe.?/i,
    /^meta$/i,
];

// ─── Field extraction ─────────────────────────────────────────────

/**
 * Recursively extract all field names from a parsed JSON value.
 */
export function extractFields(value: unknown, prefix = ''): string[] {
    if (value === null || value === undefined) return [];

    if (Array.isArray(value)) {
        // For arrays, inspect the first item only (representative sample)
        if (value.length > 0) {
            return extractFields(value[0], prefix);
        }
        return [];
    }

    if (typeof value === 'object') {
        const fields: string[] = [];
        for (const key of Object.keys(value as Record<string, unknown>)) {
            const fullKey = prefix ? `${prefix}.${key}` : key;
            fields.push(fullKey);
            const child = (value as Record<string, unknown>)[key];
            if (child && typeof child === 'object' && !Array.isArray(child)) {
                fields.push(...extractFields(child, fullKey));
            }
        }
        return fields;
    }

    return [];
}

/**
 * Count the number of items if the value is an array (top-level).
 */
export function countRows(value: unknown): number {
    if (Array.isArray(value)) return value.length;
    return 1;
}

// ─── Analyzers ────────────────────────────────────────────────────

/**
 * 1. Payload Size Analyzer — measures byte size and estimates tokens.
 */
export function analyzePayloadSize(text: string): AnalysisFinding | null {
    const bytes = Buffer.byteLength(text, 'utf-8');
    const tokens = Math.ceil(text.length / 4);

    // Try TOON encoding to calculate savings
    let toonBytes = bytes;
    let toonTokens = tokens;
    try {
        const parsed = JSON.parse(text);
        const toonText = encode(parsed, { delimiter: '|' });
        toonBytes = Buffer.byteLength(toonText, 'utf-8');
        toonTokens = Math.ceil(toonText.length / 4);
    } catch {
        // Not parseable — keep original estimates
    }

    const savings = bytes > 0 ? Math.round((1 - toonBytes / bytes) * 100) : 0;

    if (bytes > 200_000) {
        return {
            category: 'payload_size',
            severity: 'critical',
            title: `PAYLOAD: ${formatBytes(bytes)} (≈${formatNumber(tokens)} tokens)`,
            detail: `Response is ${formatBytes(bytes)} — this fills the LLM context window.\n`
                  + `    With TOON encoding: ${formatBytes(toonBytes)} (${savings}% savings, ≈${formatNumber(toonTokens)} tokens).`,
            feature: 'Presenter .limit() + TOON Encoding',
            docsPath: '/docs/presenters#limit',
            codeSnippet: [
                '  const Presenter = createPresenter(\'Items\')',
                '      .schema({ id: t.string, name: t.string, status: t.string })',
                '      .limit(50);  // ← framework-enforced cap',
            ].join('\n'),
        };
    }

    if (bytes > 50_000) {
        return {
            category: 'payload_size',
            severity: 'warning',
            title: `PAYLOAD: ${formatBytes(bytes)} (≈${formatNumber(tokens)} tokens)`,
            detail: `Response is ${formatBytes(bytes)} — consider limiting output.\n`
                  + `    With TOON encoding: ${formatBytes(toonBytes)} (${savings}% savings).`,
            feature: 'Presenter .limit() + TOON Encoding',
            docsPath: '/docs/presenters#limit',
            codeSnippet: [
                '  const Presenter = createPresenter(\'Items\')',
                '      .schema({ id: t.string, name: t.string })',
                '      .limit(50);',
            ].join('\n'),
        };
    }

    if (bytes > 10_000 && savings > 30) {
        return {
            category: 'payload_size',
            severity: 'info',
            title: `PAYLOAD: ${formatBytes(bytes)} → ${formatBytes(toonBytes)} with TOON (${savings}% savings)`,
            detail: `TOON encoding would reduce this response by ${savings}%.`,
            feature: 'TOON Encoding',
            docsPath: '/docs/presenters#toon',
            codeSnippet: [
                '  // toonSuccess() encodes arrays as pipe-delimited tables',
                '  // ~40-50% fewer tokens for list responses',
                '  return toonSuccess(data);',
            ].join('\n'),
        };
    }

    return null;
}

/**
 * 2. PII Detector — scans field names for sensitive data patterns.
 */
export function detectPii(fields: readonly string[]): { finding: AnalysisFinding | null; piiFields: string[] } {
    const detected: string[] = [];

    for (const field of fields) {
        const leaf = field.includes('.') ? field.split('.').pop()! : field;
        for (const { pattern, label } of PII_PATTERNS) {
            if (pattern.test(leaf)) {
                detected.push(label);
                break;
            }
        }
    }

    const unique = [...new Set(detected)];

    if (unique.length === 0) {
        return { finding: null, piiFields: [] };
    }

    return {
        piiFields: unique,
        finding: {
            category: 'pii_detected',
            severity: 'critical',
            title: `PII EXPOSURE — ${unique.length} sensitive field${unique.length > 1 ? 's' : ''} detected`,
            detail: `Fields reaching the LLM provider: ${unique.join(', ')}.\n`
                  + '    This is a GDPR / LGPD / HIPAA violation risk.',
            feature: 'Presenter .redactPII()',
            docsPath: '/docs/pii-redaction',
            codeSnippet: [
                '  const Presenter = createPresenter(\'Data\')',
                '      .schema({ id: t.string, name: t.string, email: t.string })',
                `      .redactPII([${unique.map(f => `'${f}'`).join(', ')}]);`,
                '      // LLM receives [REDACTED] — the real value never leaves your server',
            ].join('\n'),
        },
    };
}

/**
 * 3. Field Count Analyzer — detects excessive field exposure.
 */
export function analyzeFieldCount(fields: readonly string[]): AnalysisFinding | null {
    // Only count top-level fields
    const topLevel = fields.filter(f => !f.includes('.'));
    const count = topLevel.length;

    if (count > 20) {
        return {
            category: 'field_overflow',
            severity: 'warning',
            title: `FIELD OVERFLOW — ${count} fields exposed per object`,
            detail: `Your response exposes ${count} fields per object.\n`
                  + '    A typical Presenter allowlists 3–8 fields. Undeclared fields are stripped.',
            feature: 'Presenter Schema (Egress Firewall)',
            docsPath: '/docs/presenters',
            codeSnippet: [
                '  // Only declared fields pass through — everything else is stripped:',
                '  const Presenter = createPresenter(\'Data\')',
                '      .schema({ id: t.string, name: t.string, status: t.string });',
                `  // ${count} fields → 3 fields. Invisible columns never reach the LLM.`,
            ].join('\n'),
        };
    }

    return null;
}

/**
 * 4. Row Count Analyzer — detects unbounded array responses.
 */
export function analyzeRowCount(rowCount: number): AnalysisFinding | null {
    if (rowCount > 100) {
        return {
            category: 'row_overflow',
            severity: 'critical',
            title: `ROW OVERFLOW — ${formatNumber(rowCount)} rows in response`,
            detail: `The response contains ${formatNumber(rowCount)} rows. The LLM can productively read ~50.\n`
                  + '    The remaining rows waste tokens and increase hallucination risk.',
            feature: 'Presenter .limit()',
            docsPath: '/docs/presenters#limit',
            codeSnippet: [
                '  const Presenter = createPresenter(\'Items\')',
                '      .schema({ id: t.string, name: t.string })',
                '      .limit(50);  // ← framework-enforced, cannot be bypassed',
            ].join('\n'),
        };
    }

    if (rowCount > 50) {
        return {
            category: 'row_overflow',
            severity: 'warning',
            title: `ROW COUNT — ${rowCount} rows (consider limiting)`,
            detail: `The response contains ${rowCount} rows. Consider capping at 50 with .limit().`,
            feature: 'Presenter .limit()',
            docsPath: '/docs/presenters#limit',
            codeSnippet: [
                '  const Presenter = createPresenter(\'Items\')',
                '      .schema({ id: t.string, name: t.string })',
                '      .limit(50);',
            ].join('\n'),
        };
    }

    return null;
}

/**
 * 5. Schema Analyzer — heuristic detection of raw JSON.stringify() output.
 */
export function analyzeSchema(fields: readonly string[]): AnalysisFinding | null {
    const internalFields: string[] = [];

    for (const field of fields) {
        const leaf = field.includes('.') ? field.split('.').pop()! : field;
        for (const pattern of INTERNAL_FIELD_PATTERNS) {
            if (pattern.test(leaf)) {
                internalFields.push(leaf);
                break;
            }
        }
    }

    if (internalFields.length >= 2) {
        return {
            category: 'raw_stringify',
            severity: 'warning',
            title: `RAW JSON.stringify() — ${internalFields.length} internal fields detected`,
            detail: `Internal fields in response: ${internalFields.join(', ')}.\n`
                  + '    This suggests the handler returns raw database objects with no Presenter schema.',
            feature: 'Presenter Egress Firewall',
            docsPath: '/docs/presenters',
            codeSnippet: [
                '  // Replace JSON.stringify(dbRow) with a Presenter:',
                '  const Presenter = createPresenter(\'Data\')',
                '      .schema({ id: t.string, name: t.string, status: t.string });',
                '  // internal_margin, password_hash, tenant_id → STRIPPED',
            ].join('\n'),
        };
    }

    return null;
}

// ─── Aggregate analyzer ───────────────────────────────────────────

/**
 * Run all analyzers against a tool/call response text.
 */
export function analyzeResponse(
    toolName: string,
    messageId: string | number,
    text: string,
): ToolCallAnalysis {
    const payloadBytes = Buffer.byteLength(text, 'utf-8');
    const estimatedTokens = Math.ceil(text.length / 4);
    const findings: AnalysisFinding[] = [];

    // Parse the text to extract structured data
    let parsed: unknown = null;
    try {
        parsed = JSON.parse(text);
    } catch {
        // Not JSON — could be plain text response
    }

    const fields = parsed !== null ? extractFields(parsed) : [];
    const rowCount = parsed !== null ? countRows(parsed) : 1;

    // Run each analyzer
    const sizeFinding = analyzePayloadSize(text);
    if (sizeFinding) findings.push(sizeFinding);

    const { finding: piiFinding, piiFields } = detectPii(fields);
    if (piiFinding) findings.push(piiFinding);

    const fieldFinding = analyzeFieldCount(fields);
    if (fieldFinding) findings.push(fieldFinding);

    const rowFinding = analyzeRowCount(rowCount);
    if (rowFinding) findings.push(rowFinding);

    const schemaFinding = analyzeSchema(fields);
    if (schemaFinding) findings.push(schemaFinding);

    return {
        toolName,
        messageId,
        payloadBytes,
        estimatedTokens,
        fieldCount: fields.filter(f => !f.includes('.')).length,
        rowCount,
        piiFields,
        findings,
        timestamp: Date.now(),
    };
}

// ─── Formatting helpers ───────────────────────────────────────────

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function formatNumber(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
}
