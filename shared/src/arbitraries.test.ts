import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  arbBoardState,
  arbDisplayName,
  arbDueDate,
  arbEmail,
  arbImageDescriptor,
  arbMembershipSet
} from './arbitraries';
import { ERROR_CODES, ERROR_STATUS, errorEnvelope } from './errors';

const cpLen = (s: string) => Array.from(s).length;

describe('shared arbitraries', () => {
  it('arbEmail produces syntactically valid emails', () => {
    fc.assert(
      fc.property(arbEmail, (e) => {
        expect(e.length).toBeGreaterThanOrEqual(3);
        expect(e.length).toBeLessThanOrEqual(254);
        expect(e.split('@')).toHaveLength(2);
        expect(e.split('@')[1]).toContain('.');
      })
    );
  });

  it('arbDisplayName is 1-50 code points', () => {
    fc.assert(
      fc.property(arbDisplayName, (n) => {
        expect(cpLen(n)).toBeGreaterThanOrEqual(1);
        expect(cpLen(n)).toBeLessThanOrEqual(50);
      })
    );
  });

  it('arbDueDate is a real YYYY-MM-DD date', () => {
    fc.assert(
      fc.property(arbDueDate, (d) => {
        expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
      })
    );
  });

  it('arbImageDescriptor stays within avatar limits', () => {
    fc.assert(
      fc.property(arbImageDescriptor, (i) => {
        expect(i.byteLength).toBeLessThanOrEqual(2_097_152);
        expect(i.width).toBeLessThanOrEqual(1024);
        expect(i.height).toBeLessThanOrEqual(1024);
      })
    );
  });

  it('arbMembershipSet has unique users and an administrator', () => {
    fc.assert(
      fc.property(arbMembershipSet, (ms) => {
        expect(new Set(ms.map((m) => m.userId)).size).toBe(ms.length);
        expect(ms.some((m) => m.role === 'administrator')).toBe(true);
      })
    );
  });

  it('arbBoardState is well-formed', () => {
    fc.assert(
      fc.property(arbBoardState, (b) => {
        const keys = b.columns.map((c) => c.rankKey);
        expect(keys).toEqual([...keys].sort());
        expect(new Set(keys).size).toBe(keys.length);
        expect(b.columns.filter((c) => c.isDone).length).toBeLessThanOrEqual(1);
        const memberIds = new Set(b.members.map((m) => m.userId));
        const ids = new Set<string>();
        for (const c of b.columns) {
          const ck = c.cards.map((x) => x.rankKey);
          expect(ck).toEqual([...ck].sort());
          for (const card of c.cards) {
            expect(ids.has(card.id)).toBe(false);
            ids.add(card.id);
            expect(card.columnId).toBe(c.id);
            if (card.assigneeId) expect(memberIds.has(card.assigneeId)).toBe(true);
          }
        }
      })
    );
  });
});

describe('error contract', () => {
  it('has no CONFLICT code and builds envelopes', () => {
    expect(ERROR_CODES).not.toContain('CONFLICT');
    expect(ERROR_STATUS.LAST_ADMINISTRATOR).toBe(409);
    expect(errorEnvelope('NOT_FOUND', 'x')).toEqual({ error: { code: 'NOT_FOUND', message: 'x' } });
  });
});
