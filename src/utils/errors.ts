export type ErrorCode =
  | 'MISSING_INPUT' | 'INVALID_INPUT' | 'SUPPLIER_NOT_FOUND' | 'SUPPLIER_AMBIGUOUS'
  | 'DATA_SOURCE_UNAVAILABLE' | 'INTERNAL_ERROR' | 'RATE_LIMITED' | 'UNAUTHORIZED' | 'PAYLOAD_TOO_LARGE';

/** Error whose message is safe to show to clients. Never put SQL, hosts or credentials in `message`. */
export class AppError extends Error {
  constructor(public readonly code: ErrorCode, message: string, public readonly details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
  }
}

export const SAFE_MESSAGES: Record<ErrorCode, string> = {
  MISSING_INPUT: 'A mandatory input is missing.',
  INVALID_INPUT: 'One or more inputs are invalid.',
  SUPPLIER_NOT_FOUND: 'The supplier could not be found.',
  SUPPLIER_AMBIGUOUS: 'The supplier identity is ambiguous; clarification is required.',
  DATA_SOURCE_UNAVAILABLE: 'The training accounting data source is unavailable.',
  INTERNAL_ERROR: 'An internal error occurred.',
  RATE_LIMITED: 'Too many requests. Please retry shortly.',
  UNAUTHORIZED: 'Authentication is required.',
  PAYLOAD_TOO_LARGE: 'The request body is too large.',
};
