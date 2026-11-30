import type { ImageDescriptor, LocalDate } from './types';

/** Validation outcome. `rule` names the violated rule so callers can report it. */
export type ValidationResult = { valid: true } | { valid: false; rule: string; message: string };

const VALID: ValidationResult = { valid: true };
const invalid = (rule: string, message: string): ValidationResult => ({ valid: false, rule, message });

/** Number of Unicode code points in the NFC-normalized string. */
export const codePointLength = (s: string): number => Array.from(s.normalize('NFC')).length;

/** Strip leading/trailing whitespace (Unicode White_Space, as matched by String.trim). */
const trim = (s: string): string => s.trim();

export interface BoundedTextOptions {
  /** Reject values that contain only whitespace. */
  rejectBlank?: boolean;
}

/**
 * Validate text of `min`..`max` NFC-normalized code points after trimming
 * leading/trailing whitespace. With `rejectBlank`, whitespace-only is rejected.
 */
export function validateBoundedText(
  value: string,
  min: number,
  max: number,
  opts: BoundedTextOptions = {}
): ValidationResult {
  const trimmed = trim(value);
  if (opts.rejectBlank && trimmed.length === 0) {
    return invalid('blank', 'Value must contain at least one non-whitespace character');
  }
  const len = codePointLength(trimmed);
  if (len < min) return invalid('too_short', `Value must be at least ${min} characters`);
  if (len > max) return invalid('too_long', `Value must be at most ${max} characters`);
  return VALID;
}

/** Display name: 1-50 code points after trim. */
export function validateDisplayName(name: string): ValidationResult {
  return validateBoundedText(name, 1, 50, { rejectBlank: true });
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export interface PasswordOptions {
  /** Breached-password check; return true when the password is on the blocklist. */
  isBreached?: (normalizedPassword: string) => boolean;
}

/** Password: 8-128 NFC code points, not breached. No composition rules. */
export function validatePassword(pw: string, opts: PasswordOptions = {}): ValidationResult {
  const normalized = pw.normalize('NFC');
  const len = Array.from(normalized).length;
  if (len < PASSWORD_MIN) return invalid('too_short', `Password must be at least ${PASSWORD_MIN} characters`);
  if (len > PASSWORD_MAX) return invalid('too_long', `Password must be at most ${PASSWORD_MAX} characters`);
  if (opts.isBreached?.(normalized)) return invalid('breached', 'Password is too common');
  return VALID;
}

/** Trim and lowercase; the key used for uniqueness and storage. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Email (after normalization): 3-254 chars, one "@", non-empty local part, domain containing ".". */
export function validateEmail(email: string): ValidationResult {
  const e = normalizeEmail(email);
  if (e.length < 3 || e.length > 254) return invalid('length', 'Email must be 3 to 254 characters');
  const parts = e.split('@');
  if (parts.length !== 2) return invalid('format', 'Email must contain exactly one "@"');
  const [local, domain] = parts as [string, string];
  if (local.length === 0 || domain.length === 0 || !domain.includes('.')) {
    return invalid('format', 'Email must have a local part and a domain containing "."');
  }
  return VALID;
}

/**
 * Parse a date-only value (YYYY-MM-DD) that is a real calendar date.
 * Returns the date string, or null when malformed or not a real date.
 */
export function parseDueDate(value: string): LocalDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return null;
  const days = [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  if (d > days) return null;
  return value;
}

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function validateDueDate(value: string): ValidationResult {
  return parseDueDate(value) === null
    ? invalid('format', 'Due date must be a valid date in YYYY-MM-DD format')
    : VALID;
}

export const AVATAR_MAX_BYTES = 2_097_152;
export const AVATAR_MAX_DIMENSION = 1024;

/** Avatar: PNG/JPEG, <= 2,097,152 bytes, <= 1024x1024. `rule` identifies the invalid property. */
export function validateAvatarDescriptor(img: ImageDescriptor): ValidationResult {
  if (img.mimeType !== 'image/png' && img.mimeType !== 'image/jpeg') {
    return invalid('format', 'Avatar must be PNG or JPEG');
  }
  if (!Number.isInteger(img.byteLength) || img.byteLength < 1 || img.byteLength > AVATAR_MAX_BYTES) {
    return invalid('size', 'Avatar must be at most 2 MB');
  }
  if (
    !Number.isInteger(img.width) ||
    !Number.isInteger(img.height) ||
    img.width < 1 ||
    img.height < 1 ||
    img.width > AVATAR_MAX_DIMENSION ||
    img.height > AVATAR_MAX_DIMENSION
  ) {
    return invalid('dimensions', 'Avatar must be at most 1024 by 1024 pixels');
  }
  return VALID;
}
