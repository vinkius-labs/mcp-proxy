/**
 * JSON-RPC streaming parser for MCP stdio transport.
 *
 * Buffers incoming bytes and emits complete JSON-RPC messages.
 * Handles newline-delimited JSON — the standard MCP stdio format.
 *
 * Also correlates request IDs to tool names so we can label
 * which tool each response belongs to.
 * @module
 */
import type { JsonRpcMessage, JsonRpcRequest, JsonRpcResponse } from './types.js';

// ─── Parser ───────────────────────────────────────────────────────

export class JsonRpcParser {
    private buffer = '';
    private readonly pendingRequests = new Map<string | number, string>();

    /**
     * Feed raw bytes into the parser.
     * Returns an array of complete JSON-RPC messages parsed from the buffer.
     */
    feed(chunk: string): JsonRpcMessage[] {
        this.buffer += chunk;
        const messages: JsonRpcMessage[] = [];

        // Split on newlines — each line is a potential JSON-RPC message
        const lines = this.buffer.split('\n');

        // Keep the last fragment (may be incomplete)
        this.buffer = lines.pop() ?? '';

        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed === '') continue;

            try {
                const parsed = JSON.parse(trimmed) as JsonRpcMessage;

                // Validate basic JSON-RPC structure
                if (parsed && typeof parsed === 'object' && 'jsonrpc' in parsed) {
                    messages.push(parsed);
                }
            } catch {
                // Not valid JSON — skip this line (could be debug output)
            }
        }

        return messages;
    }

    /**
     * Track a request so we can correlate the response to a tool name.
     */
    trackRequest(msg: JsonRpcRequest): void {
        if (msg.id !== undefined && msg.method === 'tools/call') {
            const params = msg.params as { name?: string } | undefined;
            const toolName = params?.name ?? 'unknown';
            this.pendingRequests.set(msg.id, toolName);
        }
    }

    /**
     * Resolve a response to its original tool name.
     * Returns the tool name and removes it from the pending map.
     */
    resolveResponse(msg: JsonRpcResponse): string | null {
        const toolName = this.pendingRequests.get(msg.id) ?? null;
        if (toolName !== null) {
            this.pendingRequests.delete(msg.id);
        }
        return toolName;
    }

    /**
     * Flush any remaining buffer content.
     */
    flush(): JsonRpcMessage[] {
        const trimmed = this.buffer.trim();
        this.buffer = '';
        if (trimmed === '') return [];

        try {
            const parsed = JSON.parse(trimmed) as JsonRpcMessage;
            if (parsed && typeof parsed === 'object' && 'jsonrpc' in parsed) {
                return [parsed];
            }
        } catch {
            // Incomplete or invalid — discard
        }

        return [];
    }
}

// ─── Utility type guards ──────────────────────────────────────────

export function isRequest(msg: JsonRpcMessage): msg is JsonRpcRequest {
    return 'method' in msg;
}

export function isResponse(msg: JsonRpcMessage): msg is JsonRpcResponse {
    return 'result' in msg || 'error' in msg;
}

/**
 * Check if a response is a tools/call result (has content array).
 */
export function isToolCallResult(msg: JsonRpcResponse): boolean {
    if (!msg.result || typeof msg.result !== 'object') return false;
    const result = msg.result as Record<string, unknown>;
    return Array.isArray(result.content);
}

/**
 * Extract the text content from a tools/call result.
 */
export function extractTextContent(msg: JsonRpcResponse): string | null {
    if (!msg.result || typeof msg.result !== 'object') return null;
    const result = msg.result as { content?: Array<{ type: string; text?: string }> };
    if (!Array.isArray(result.content)) return null;

    const textParts: string[] = [];
    for (const block of result.content) {
        if (block.type === 'text' && typeof block.text === 'string') {
            textParts.push(block.text);
        }
    }

    return textParts.length > 0 ? textParts.join('\n') : null;
}
