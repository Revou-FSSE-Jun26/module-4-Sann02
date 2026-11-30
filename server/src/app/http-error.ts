import { ERROR_STATUS, type ErrorCode } from '@revotask/shared';

/** HTTP statuses the API may emit: the Error Contract Appendix set plus 423 (locked) and 500. */
export const LOCKED_STATUS = 423;

/** Error thrown by handlers/services; mapped to the common error envelope by `errorHandler`. */
export class HttpError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    message: string = code,
    options: { fields?: Record<string, string>; status?: number; retryAfterSeconds?: number } = {}
  ) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
    this.status = options.status ?? ERROR_STATUS[code];
    if (options.fields) this.fields = options.fields;
    if (options.retryAfterSeconds) this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function statusForCode(code: ErrorCode): number {
  return ERROR_STATUS[code];
}
