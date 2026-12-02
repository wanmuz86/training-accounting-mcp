import { AppError, SAFE_MESSAGES } from './errors.js';

export interface Metadata { data_source: string; dataset_version: string; retrieved_at: string }
export type Payload = Record<string, unknown>;
export interface McpResult { [k: string]: unknown; content: { type: 'text'; text: string }[]; structuredContent: Payload; isError?: boolean }

export const DATA_SOURCE = 'Training Accounting Database';

export function metadata(datasetVersion: string, source = DATA_SOURCE, now = new Date()): Metadata {
  return { data_source: source, dataset_version: datasetVersion, retrieved_at: now.toISOString() };
}

export function toMcpResult(payload: Payload, isError = false): McpResult {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload, ...(isError ? { isError: true } : {}) };
}

export function errorPayload(e: unknown): Payload {
  if (e instanceof AppError) {
    return { status: 'error', error_code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) };
  }
  // Unknown errors are never echoed: no stack traces, SQL, hosts or credentials.
  return { status: 'error', error_code: 'INTERNAL_ERROR', message: SAFE_MESSAGES.INTERNAL_ERROR };
}
