import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { normalizeEmail, validateEmail } from '../validation';

// Reference oracle for the rule in Requirement 1.3 (applied to the trimmed, lowercased address).
function oracle(input: string): boolean {
  const e = input.trim().toLowerCase();
  if (e.length < 3 || e.length > 254) return false;
  const parts = e.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts as [string, string];
  return local.length > 0 && domain.length > 0 && domain.includes('.');
}

const piece = fc.string({ maxLength: 12 });
const emailish = fc
  .tuple(
    fc.constantFrom('', ' ', '  \t'),
    piece,
    fc.constantFrom('@', '@', '@', '@@', ''),
    piece,
    fc.constantFrom('.', '', '.com'),
    piece,
    fc.constantFrom('', ' ', '\n'),
  )
  .map(([a, b, c, d, e, f, g]) => a + b + c + d + e + f + g);

const longEmail = fc
  .tuple(fc.integer({ min: 240, max: 270 }), fc.constantFrom('a', 'B'))
  .map(([n, ch]) => ch.repeat(n - 6) + '@x.' + 'yz' + 'q');

describe('Property 2: Email validation and normalization are deterministic', () => {
  // Feature: revotask-kanban-board, Property 2: Email validation and normalization are deterministic
  // **Validates: Requirements 1.3**
  it('validateEmail accepts iff the 1.3 shape and length rule holds', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 40 }), emailish, longEmail), (s) => {
        expect(validateEmail(s).valid).toBe(oracle(s));
      }),
      { numRuns: 500 },
    );
  });

  it('normalizeEmail is idempotent, lowercase and trimmed for accepted emails', () => {
    fc.assert(
      fc.property(emailish, (s) => {
        fc.pre(validateEmail(s).valid);
        const n = normalizeEmail(s);
        expect(normalizeEmail(n)).toBe(n);
        expect(n).toBe(n.toLowerCase());
        expect(n).toBe(n.trim());
      }),
      { numRuns: 500 },
    );
  });

  it('is deterministic and handles boundary lengths', () => {
    const at = (n: number) => 'a'.repeat(n - 4) + '@b.c';
    expect(validateEmail(at(254)).valid).toBe(true);
    expect(validateEmail(at(255)).valid).toBe(false);
    expect(validateEmail('a@').valid).toBe(false);
    expect(validateEmail('a@b').valid).toBe(false);
    expect(validateEmail('  A@B.C ').valid).toBe(true);
    expect(normalizeEmail('  A@B.C ')).toBe('a@b.c');
  });
});
