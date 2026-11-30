import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validatePassword } from '../validation';

const codePoints = (s: string) => Array.from(s.normalize('NFC')).length;

// Strings spanning short, in-range and over-long, including astral code points.
const arbPassword = fc.oneof(
  fc.string({ unit: 'binary', minLength: 0, maxLength: 20 }),
  fc.string({ unit: 'binary', minLength: 0, maxLength: 160 }),
  fc.string({ unit: 'grapheme', minLength: 0, maxLength: 140 }),
  fc.integer({ min: 0, max: 140 }).chain((n) => fc.constant('a'.repeat(n))),
  fc.integer({ min: 0, max: 140 }).chain((n) => fc.constant('😀'.repeat(n)))
);

describe('password validation', () => {
  // Feature: revotask-kanban-board, Property 1: Password validation matches the defined rule
  // **Validates: Requirements 1.2**
  it('Property 1: accepts iff 8-128 code points and not in the blocklist', () => {
    fc.assert(
      fc.property(arbPassword, fc.boolean(), (pw, blocked) => {
        const blocklist = new Set(blocked ? [pw.normalize('NFC')] : []);
        const result = validatePassword(pw, { isBreached: (p) => blocklist.has(p) });
        const len = codePoints(pw);
        const expected = len >= 8 && len <= 128 && !blocked;
        expect(result.valid).toBe(expected);
      }),
      { numRuns: 100 }
    );
  });

  it('boundaries: 7 rejected, 8 and 128 accepted, 129 rejected; astral counts as one', () => {
    expect(validatePassword('a'.repeat(7)).valid).toBe(false);
    expect(validatePassword('a'.repeat(8)).valid).toBe(true);
    expect(validatePassword('😀'.repeat(128)).valid).toBe(true);
    expect(validatePassword('😀'.repeat(129)).valid).toBe(false);
  });
});
