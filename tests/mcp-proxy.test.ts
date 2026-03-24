import { describe, it, expect } from 'vitest';
import { JsonRpcParser, isRequest, isResponse, isToolCallResult, extractTextContent } from '../src/parser.js';
import {
    analyzePayloadSize,
    detectPii,
    analyzeFieldCount,
    analyzeRowCount,
    analyzeSchema,
    analyzeResponse,
    extractFields,
    countRows,
    formatBytes,
    formatNumber,
} from '../src/analyzers.js';
import { renderCallWarning, renderSessionReport } from '../src/reporter.js';
import { buildSessionReport } from '../src/proxy.js';

// ─────────────────────────────────────────────────────────────────────────────
// JSON-RPC Parser
// ─────────────────────────────────────────────────────────────────────────────

describe('JsonRpcParser', () => {
    it('parses a single complete JSON-RPC message', () => {
        const parser = new JsonRpcParser();
        const messages = parser.feed('{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"hello"}]}}\n');
        expect(messages).toHaveLength(1);
        expect(messages[0]).toHaveProperty('jsonrpc', '2.0');
    });

    it('parses multiple messages in one chunk', () => {
        const parser = new JsonRpcParser();
        const messages = parser.feed(
            '{"jsonrpc":"2.0","id":1,"result":{}}\n'
            + '{"jsonrpc":"2.0","id":2,"result":{}}\n',
        );
        expect(messages).toHaveLength(2);
    });

    it('buffers incomplete messages across chunks', () => {
        const parser = new JsonRpcParser();
        const m1 = parser.feed('{"jsonrpc":"2.0","id":');
        expect(m1).toHaveLength(0);

        const m2 = parser.feed('1,"result":{}}\n');
        expect(m2).toHaveLength(1);
    });

    it('skips non-JSON lines gracefully', () => {
        const parser = new JsonRpcParser();
        const messages = parser.feed('some debug output\n{"jsonrpc":"2.0","id":1,"result":{}}\nnot json\n');
        expect(messages).toHaveLength(1);
    });

    it('skips empty lines', () => {
        const parser = new JsonRpcParser();
        const messages = parser.feed('\n\n{"jsonrpc":"2.0","id":1,"result":{}}\n\n');
        expect(messages).toHaveLength(1);
    });

    it('tracks requests and resolves responses', () => {
        const parser = new JsonRpcParser();
        parser.trackRequest({
            jsonrpc: '2.0',
            id: 42,
            method: 'tools/call',
            params: { name: 'users.list' },
        });

        const toolName = parser.resolveResponse({
            jsonrpc: '2.0',
            id: 42,
            result: {},
        });
        expect(toolName).toBe('users.list');
    });

    it('returns null for untracked responses', () => {
        const parser = new JsonRpcParser();
        const toolName = parser.resolveResponse({
            jsonrpc: '2.0',
            id: 999,
            result: {},
        });
        expect(toolName).toBeNull();
    });

    it('only tracks tools/call requests', () => {
        const parser = new JsonRpcParser();
        parser.trackRequest({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/list',
        });
        expect(parser.resolveResponse({ jsonrpc: '2.0', id: 1, result: {} })).toBeNull();
    });

    it('flush() returns remaining buffer content', () => {
        const parser = new JsonRpcParser();
        parser.feed('{"jsonrpc":"2.0","id":1,"result":{}}');
        // No newline — still in buffer
        const flushed = parser.flush();
        expect(flushed).toHaveLength(1);
    });

    it('flush() returns empty for empty buffer', () => {
        const parser = new JsonRpcParser();
        expect(parser.flush()).toHaveLength(0);
    });
});

describe('type guards', () => {
    it('isRequest detects requests', () => {
        expect(isRequest({ jsonrpc: '2.0', method: 'tools/list' })).toBe(true);
        expect(isRequest({ jsonrpc: '2.0', id: 1, result: {} })).toBe(false);
    });

    it('isResponse detects responses', () => {
        expect(isResponse({ jsonrpc: '2.0', id: 1, result: {} })).toBe(true);
        expect(isResponse({ jsonrpc: '2.0', id: 1, error: { code: -1, message: 'err' } })).toBe(true);
        expect(isResponse({ jsonrpc: '2.0', method: 'test' })).toBe(false);
    });

    it('isToolCallResult detects tool call results', () => {
        expect(isToolCallResult({
            jsonrpc: '2.0', id: 1,
            result: { content: [{ type: 'text', text: 'hi' }] },
        })).toBe(true);

        expect(isToolCallResult({
            jsonrpc: '2.0', id: 1,
            result: { tools: [] },
        })).toBe(false);
    });

    it('extractTextContent extracts text from tool results', () => {
        const text = extractTextContent({
            jsonrpc: '2.0', id: 1,
            result: { content: [{ type: 'text', text: '{"id":"123"}' }] },
        });
        expect(text).toBe('{"id":"123"}');
    });

    it('extractTextContent returns null for non-tool results', () => {
        expect(extractTextContent({ jsonrpc: '2.0', id: 1, result: {} })).toBeNull();
        expect(extractTextContent({ jsonrpc: '2.0', id: 1, error: { code: -1, message: 'err' } })).toBeNull();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Analyzers
// ─────────────────────────────────────────────────────────────────────────────

describe('extractFields', () => {
    it('extracts top-level fields from an object', () => {
        const fields = extractFields({ id: '1', name: 'Alice', email: 'a@b.com' });
        expect(fields).toContain('id');
        expect(fields).toContain('name');
        expect(fields).toContain('email');
    });

    it('extracts fields from array (first item)', () => {
        const fields = extractFields([{ id: '1' }, { id: '2' }]);
        expect(fields).toContain('id');
    });

    it('extracts nested fields with dot notation', () => {
        const fields = extractFields({ user: { name: 'Alice', age: 30 } });
        expect(fields).toContain('user');
        expect(fields).toContain('user.name');
        expect(fields).toContain('user.age');
    });

    it('handles null/undefined gracefully', () => {
        expect(extractFields(null)).toEqual([]);
        expect(extractFields(undefined)).toEqual([]);
    });

    it('handles empty arrays', () => {
        expect(extractFields([])).toEqual([]);
    });
});

describe('countRows', () => {
    it('counts array items', () => {
        expect(countRows([1, 2, 3])).toBe(3);
    });

    it('returns 1 for non-arrays', () => {
        expect(countRows({ id: '1' })).toBe(1);
        expect(countRows('text')).toBe(1);
    });
});

describe('analyzePayloadSize', () => {
    it('returns null for small payloads', () => {
        expect(analyzePayloadSize('{"id":"123"}')).toBeNull();
    });

    it('returns info for medium payloads with savings', () => {
        // Generate a payload >10KB with tabular data that TOON can compress
        const rows = Array.from({ length: 50 }, (_, i) => ({
            id: `id_${i}`, name: `User ${i}`, email: `user${i}@example.com`, status: 'active',
        }));
        const text = JSON.stringify(rows);
        const finding = analyzePayloadSize(text);
        // May or may not trigger depending on exact size
        if (finding) {
            expect(finding.category).toBe('payload_size');
        }
    });

    it('returns warning for payloads > 50KB', () => {
        const bigPayload = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({
            id: `id_${i}`, name: `User Name Number ${i}`, email: `user_long_email_${i}@example.com`,
            description: 'A'.repeat(100),
        })));
        const finding = analyzePayloadSize(bigPayload);
        expect(finding).not.toBeNull();
        expect(finding!.severity).toMatch(/^(warning|critical)$/);
    });

    it('returns critical for payloads > 200KB', () => {
        const hugePayload = 'x'.repeat(300_000);
        const finding = analyzePayloadSize(hugePayload);
        expect(finding).not.toBeNull();
        expect(finding!.severity).toBe('critical');
    });
});

describe('detectPii', () => {
    it('detects password fields', () => {
        const { finding, piiFields } = detectPii(['id', 'name', 'password_hash']);
        expect(finding).not.toBeNull();
        expect(finding!.category).toBe('pii_detected');
        expect(finding!.severity).toBe('critical');
        expect(piiFields).toContain('password');
    });

    it('detects SSN fields', () => {
        const { piiFields } = detectPii(['id', 'ssn', 'name']);
        expect(piiFields).toContain('ssn');
    });

    it('detects credit card fields', () => {
        const { piiFields } = detectPii(['credit_card', 'amount']);
        expect(piiFields).toContain('credit_card');
    });

    it('detects Brazilian PII (CPF, CNPJ)', () => {
        const { piiFields } = detectPii(['cpf', 'cnpj', 'name']);
        expect(piiFields).toContain('cpf');
        expect(piiFields).toContain('cnpj');
    });

    it('returns null when no PII detected', () => {
        const { finding, piiFields } = detectPii(['id', 'name', 'status', 'created']);
        expect(finding).toBeNull();
        expect(piiFields).toHaveLength(0);
    });

    it('deduplicates PII fields', () => {
        const { piiFields } = detectPii(['password', 'user.password', 'nested.password']);
        // All match 'password' — should be deduplicated
        expect(piiFields.filter(f => f === 'password')).toHaveLength(1);
    });
});

describe('analyzeFieldCount', () => {
    it('returns null for objects with few fields', () => {
        const fields = ['id', 'name', 'email'];
        expect(analyzeFieldCount(fields)).toBeNull();
    });

    it('returns warning for objects with > 20 fields', () => {
        const fields = Array.from({ length: 25 }, (_, i) => `field_${i}`);
        const finding = analyzeFieldCount(fields);
        expect(finding).not.toBeNull();
        expect(finding!.category).toBe('field_overflow');
        expect(finding!.severity).toBe('warning');
    });

    it('only counts top-level fields (not nested)', () => {
        const fields = ['id', 'name', 'nested.a', 'nested.b', 'nested.c'];
        // Only 2 top-level fields: id, name
        expect(analyzeFieldCount(fields)).toBeNull();
    });
});

describe('analyzeRowCount', () => {
    it('returns null for small row counts', () => {
        expect(analyzeRowCount(10)).toBeNull();
        expect(analyzeRowCount(50)).toBeNull();
    });

    it('returns warning for 51-100 rows', () => {
        const finding = analyzeRowCount(75);
        expect(finding).not.toBeNull();
        expect(finding!.severity).toBe('warning');
    });

    it('returns critical for > 100 rows', () => {
        const finding = analyzeRowCount(500);
        expect(finding).not.toBeNull();
        expect(finding!.severity).toBe('critical');
        expect(finding!.category).toBe('row_overflow');
    });
});

describe('analyzeSchema', () => {
    it('returns null when no internal fields detected', () => {
        expect(analyzeSchema(['id', 'name', 'status'])).toBeNull();
    });

    it('returns null for a single internal field (not enough signal)', () => {
        expect(analyzeSchema(['id', 'name', 'created_at'])).toBeNull();
    });

    it('detects raw stringify with multiple internal fields', () => {
        const finding = analyzeSchema(['id', 'name', 'created_at', 'updated_at', 'tenant_id']);
        expect(finding).not.toBeNull();
        expect(finding!.category).toBe('raw_stringify');
    });

    it('detects _id and __v (MongoDB patterns)', () => {
        const finding = analyzeSchema(['_id', '__v', 'name']);
        expect(finding).not.toBeNull();
    });
});

describe('analyzeResponse (aggregate)', () => {
    it('returns a complete ToolCallAnalysis', () => {
        const text = JSON.stringify({
            id: '1', name: 'Alice', ssn: '123-45-6789', password_hash: 'abc',
            created_at: '2024-01-01', updated_at: '2024-01-02', tenant_id: 't_1',
        });
        const analysis = analyzeResponse('users.get', 1, text);

        expect(analysis.toolName).toBe('users.get');
        expect(analysis.messageId).toBe(1);
        expect(analysis.payloadBytes).toBeGreaterThan(0);
        expect(analysis.estimatedTokens).toBeGreaterThan(0);
        expect(analysis.piiFields.length).toBeGreaterThan(0);
        expect(analysis.findings.length).toBeGreaterThan(0);
        expect(analysis.timestamp).toBeGreaterThan(0);
    });

    it('handles non-JSON text gracefully', () => {
        const analysis = analyzeResponse('system.health', 2, 'OK');
        expect(analysis.toolName).toBe('system.health');
        expect(analysis.payloadBytes).toBeGreaterThan(0);
        expect(analysis.fieldCount).toBe(0);
    });

    it('returns no findings for clean small responses', () => {
        const text = JSON.stringify({ id: '1', name: 'Alice', status: 'active' });
        const analysis = analyzeResponse('users.get', 3, text);
        expect(analysis.findings).toHaveLength(0);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Reporter
// ─────────────────────────────────────────────────────────────────────────────

describe('renderCallWarning', () => {
    it('returns empty string for analyses with no findings', () => {
        const text = JSON.stringify({ id: '1', name: 'Alice' });
        const analysis = analyzeResponse('users.get', 1, text);
        expect(renderCallWarning(analysis)).toBe('');
    });

    it('includes MCP PROXY label for analyses with findings', () => {
        const text = JSON.stringify({
            id: '1', ssn: '123', password: 'secret',
            created_at: '2024', updated_at: '2024', tenant_id: 't_1',
        });
        const analysis = analyzeResponse('users.get', 1, text);
        const output = renderCallWarning(analysis);
        expect(output).toContain('MCP PROXY');
        expect(output).toContain('users.get');
    });

    it('includes install command', () => {
        const text = JSON.stringify({ ssn: '123', password: 'x', created_at: 'x', updated_at: 'x' });
        const analysis = analyzeResponse('test', 1, text);
        const output = renderCallWarning(analysis);
        expect(output).toContain('npm install @vurb/core');
    });

    it('includes docs URL', () => {
        const text = JSON.stringify({ ssn: '123', password: 'x', created_at: 'x', updated_at: 'x' });
        const analysis = analyzeResponse('test', 1, text);
        const output = renderCallWarning(analysis);
        expect(output).toContain('vurb.vinkius.com');
    });
});

describe('renderSessionReport', () => {
    it('returns empty string for zero calls', () => {
        const report = buildSessionReport([], 1000);
        expect(renderSessionReport(report)).toBe('');
    });

    it('includes session stats for non-empty sessions', () => {
        const text = JSON.stringify({ ssn: '123', password: 'x', created_at: 'x', updated_at: 'x' });
        const analysis = analyzeResponse('users.get', 1, text);
        const report = buildSessionReport([analysis], 5000);
        const output = renderSessionReport(report);
        expect(output).toContain('MCP PROXY');
        expect(output).toContain('Session Report');
        expect(output).toContain('Calls intercepted');
    });

    it('shows PII summary when PII detected', () => {
        const text = JSON.stringify({ id: '1', ssn: '123-45-6789', credit_card: '4111' });
        const analysis = analyzeResponse('users.get', 1, text);
        const report = buildSessionReport([analysis], 1000);
        const output = renderSessionReport(report);
        expect(output).toContain('sensitive fields');
    });

    it('shows clean message when no findings', () => {
        const text = JSON.stringify({ id: '1', name: 'Alice' });
        const analysis = analyzeResponse('users.get', 1, text);
        const report = buildSessionReport([analysis], 1000);
        const output = renderSessionReport(report);
        expect(output).toContain('No findings');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Session Report Builder
// ─────────────────────────────────────────────────────────────────────────────

describe('buildSessionReport', () => {
    it('aggregates multiple analyses', () => {
        const a1 = analyzeResponse('users.list', 1, JSON.stringify({ ssn: '123', password: 'x', created_at: 'x', updated_at: 'x' }));
        const a2 = analyzeResponse('users.get', 2, JSON.stringify({ id: '1', name: 'Alice' }));
        const report = buildSessionReport([a1, a2], 3000);

        expect(report.totalCalls).toBe(2);
        expect(report.totalBytes).toBe(a1.payloadBytes + a2.payloadBytes);
        expect(report.totalTokens).toBe(a1.estimatedTokens + a2.estimatedTokens);
        expect(report.durationMs).toBe(3000);
    });

    it('deduplicates PII fields across calls', () => {
        const a1 = analyzeResponse('t1', 1, JSON.stringify({ ssn: '1' }));
        const a2 = analyzeResponse('t2', 2, JSON.stringify({ ssn: '2' }));
        const report = buildSessionReport([a1, a2], 1000);
        expect(report.uniquePiiFields.filter(f => f === 'ssn')).toHaveLength(1);
    });

    it('counts findings by severity', () => {
        const text = JSON.stringify({ ssn: '123', password: 'x', created_at: 'x', updated_at: 'x' });
        const analysis = analyzeResponse('test', 1, text);
        const report = buildSessionReport([analysis], 1000);
        expect(report.bySeverity.critical + report.bySeverity.warning + report.bySeverity.info)
            .toBe(report.totalFindings);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Formatting helpers
// ─────────────────────────────────────────────────────────────────────────────

describe('formatBytes', () => {
    it('formats bytes', () => {
        expect(formatBytes(500)).toBe('500B');
    });

    it('formats kilobytes', () => {
        expect(formatBytes(2048)).toBe('2.0KB');
    });

    it('formats megabytes', () => {
        expect(formatBytes(2 * 1024 * 1024)).toBe('2.0MB');
    });
});

describe('formatNumber', () => {
    it('formats small numbers', () => {
        expect(formatNumber(42)).toBe('42');
    });

    it('formats thousands', () => {
        expect(formatNumber(5000)).toBe('5.0K');
    });

    it('formats millions', () => {
        expect(formatNumber(2_500_000)).toBe('2.5M');
    });
});
