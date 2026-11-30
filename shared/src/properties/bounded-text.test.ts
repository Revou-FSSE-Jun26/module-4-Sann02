import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateBoundedText, validateDisplayName } from '../validation';

// Independent oracle for the rule in the design.
const oracle = (value: string, min: number, max: number, rejectBlank: boolean): boolean => {
  const t = value.trim();
  const len = Array.from(t.normalize('NFC')).length;
  if (rejectBlank && t.length === 0) return false;
  return len >= min && len <= max;
};

const ws = fc.string({
  unit: fc.constantFrom(' ', '\t', '\n', '\r', '\u00a0', '\u2003', '\u3000'),
  maxLength: 4
});
const body = fc.oneof(
  fc.string({ maxLength: 60 }),
  fc.string({ unit: 'binary', maxLength: 60 }),
  fc.string({ unit: fc.constantFrom('a', 'é', 'e\u0301', '😀', '漢', ' '), maxLength: 60 })
);
const arbText = fc.tuple(ws, body, ws).map(([a, b, c]) => a + b + c);

describe('Property 3: bounded-text validation', () => {
  // Feature: revotask-kanban-board, Property 3: Display name and bounded-text validation match the defined rule
  // **Validates: Requirements 1.7, 4.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 10.4, 10.5**
  it('validateBoundedText accepts iff trimmed code-point length is in range (and non-blank when required)', () => {
    fc.assert(
      fc.property(
        arbText,
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 60 }),
        fc.boolean(),
        (value, min, extra, rejectBlank) => {
          const max = min + extra;
          const r = validateBoundedText(value, min, max, { rejectBlank });
          expect(r.valid).toBe(oracle(value, min, max, rejectBlank));
        }
      ),
      { numRuns: 500 }
    );
  });

  // Feature: revotask-kanban-board, Property 3: Display name and bounded-text validation match the defined rule
  it('validateDisplayName accepts iff 1-50 code points after trim and not blank', () => {
    fc.assert(
      fc.property(arbText, (value) => {
        expect(validateDisplayName(value).valid).toBe(oracle(value, 1, 50, true));
      }),
      { numRuns: 500 }
    );
  });

  it('boundary lengths: exactly max accepted, max+1 rejected, surrogate pairs count once', () => {
    expect(validateBoundedText('😀'.repeat(50), 1, 50).valid).toBe(true);
    expect(validateBoundedText('😀'.repeat(51), 1, 50).valid).toBe(false);
    expect(validateDisplayName('   ').valid).toBe(false);
    expect(validateDisplayName('  x  ').valid).toBe(true);
  });
});
