/** Normative error codes and HTTP statuses (Error Contract Appendix in requirements.md). */
export const ERROR_STATUS = {
  AUTHENTICATION_REQUIRED: 401,
  BOARD_CAPACITY_REACHED: 409,
  BOARD_LIMIT_REACHED: 409,
  BOARD_RESTORE_UNAVAILABLE: 409,
  CARD_LIMIT_REACHED: 409,
  COLUMN_NOT_EMPTY: 409,
  COLUMN_LIMIT_REACHED: 409,
  EMAIL_IN_USE: 409,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  IDEMPOTENCY_KEY_REUSED: 409,
  INVALID_CREDENTIALS: 401,
  INVALID_AVATAR: 400,
  INVALID_CURRENT_PASSWORD: 403,
  INVALID_DESTINATION: 400,
  INVALID_MENTION: 400,
  INVALID_RESET_TOKEN: 401,
  INVALID_VERIFICATION_TOKEN: 401,
  INVITATION_EXPIRED: 410,
  INVITATION_NOT_PENDING: 409,
  INVITATION_PENDING: 409,
  LAST_ADMINISTRATOR: 409,
  MESSAGE_ENQUEUE_UNAVAILABLE: 503,
  MOVE_ANCHOR_CONFLICT: 409,
  NOT_FOUND: 404,
  PERSISTENCE_ERROR: 500,
  PROFILE_NOT_AVAILABLE: 404,
  RATE_LIMITED: 429,
  RESTORE_CONFLICT: 409,
  SEARCH_CURSOR_STALE: 409,
  VALIDATION_ERROR: 400,
  VERSION_CONFLICT: 409
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export const ERROR_CODES = Object.keys(ERROR_STATUS) as ErrorCode[];

/** Common error envelope: `{ error: { code, message, fields? } }`. */
export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string>;
  };
}

export function errorEnvelope(
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>
): ErrorEnvelope {
  return { error: fields ? { code, message, fields } : { code, message } };
}
