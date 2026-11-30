import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { applyRoleChange, applyRemoval } from '../domain/roles';
import { arbMembershipSet } from '../arbitraries';
import type { Member } from '../types';

type Model = { members: Member[] };
type Real = { members: Member[] };

const admins = (ms: readonly Member[]) => ms.filter((m) => m.role === 'administrator').length;

/** Shared check: apply an operation, then verify the invariants against the pre-state. */
function step(
  real: Real,
  run: (before: Member[]) => ReturnType<typeof applyRemoval>,
  wouldZeroAdmins: (before: Member[]) => boolean
) {
  const before = real.members;
  const snapshot = structuredClone(before);
  const res = run(before);

  // The input is never mutated.
  expect(before).toEqual(snapshot);

  if (res.ok) {
    // A committed operation never leaves zero administrators.
    expect(admins(res.value)).toBeGreaterThanOrEqual(1);
    expect(wouldZeroAdmins(snapshot)).toBe(false);
    real.members = res.value;
  } else if (res.error === 'LAST_ADMINISTRATOR') {
    // Rejected because it would have removed the last administrator.
    expect(wouldZeroAdmins(snapshot)).toBe(true);
    expect(real.members).toEqual(snapshot);
  } else {
    // Other rejections also leave membership unchanged.
    expect(real.members).toEqual(snapshot);
  }
  expect(admins(real.members)).toBeGreaterThanOrEqual(1);
}

class RoleChangeCmd implements fc.Command<Model, Real> {
  constructor(readonly idx: number, readonly role: string) {}
  check = () => true;
  run(m: Model, r: Real) {
    const target = r.members[this.idx % r.members.length]!.userId;
    const role = this.role;
    step(
      r,
      (before) => applyRoleChange(before, target, role) as ReturnType<typeof applyRemoval>,
      (before) => {
        const cur = before.find((x) => x.userId === target);
        return !!cur && cur.role === 'administrator' && role === 'member' && admins(before) === 1;
      }
    );
    m.members = r.members;
  }
  toString = () => `roleChange(${this.idx}, ${this.role})`;
}

class RemoveCmd implements fc.Command<Model, Real> {
  constructor(readonly idx: number) {}
  check = () => true;
  run(m: Model, r: Real) {
    const target = r.members[this.idx % r.members.length]!.userId;
    step(
      r,
      (before) => applyRemoval(before, target),
      (before) => {
        const cur = before.find((x) => x.userId === target);
        return !!cur && cur.role === 'administrator' && admins(before) === 1;
      }
    );
    m.members = r.members;
  }
  toString = () => `remove/leave(${this.idx})`;
}

class UnknownUserCmd implements fc.Command<Model, Real> {
  check = () => true;
  run(m: Model, r: Real) {
    step(
      r,
      (before) => applyRemoval(before, 'no-such-user'),
      () => false
    );
    m.members = r.members;
  }
  toString = () => 'removeUnknown()';
}

class InvalidRoleCmd implements fc.Command<Model, Real> {
  constructor(readonly idx: number) {}
  check = () => true;
  run(m: Model, r: Real) {
    const target = r.members[this.idx % r.members.length]!.userId;
    step(
      r,
      (before) => applyRoleChange(before, target, 'owner') as ReturnType<typeof applyRemoval>,
      () => false
    );
    m.members = r.members;
  }
  toString = () => `invalidRole(${this.idx})`;
}

const arbCommands = [
  fc.tuple(fc.nat(100), fc.constantFrom('member', 'administrator')).map(([i, r]) => new RoleChangeCmd(i, r)),
  fc.nat(100).map((i) => new RemoveCmd(i)),
  fc.constant(new UnknownUserCmd()),
  fc.nat(100).map((i) => new InvalidRoleCmd(i))
];

describe('Property 16: last-administrator invariant', () => {
  // Feature: revotask-kanban-board, Property 16: The last-administrator invariant always holds
  // **Validates: Requirements 3.5, 6.6, 6.8**
  it('no operation sequence ever leaves zero administrators; rejected operations change nothing', () => {
    fc.assert(
      fc.property(arbMembershipSet, fc.commands(arbCommands, { maxCommands: 40 }), (initial, cmds) => {
        // Operations need a non-empty set; arbMembershipSet guarantees one, and the guard keeps it so.
        const setup = () => ({
          model: { members: initial } as Model,
          real: { members: initial } as Real
        });
        fc.modelRun(setup, cmds);
      }),
      { numRuns: 200 }
    );
  });

  it('rejects demoting or removing the sole administrator', () => {
    const solo: Member[] = [
      { userId: 'a', role: 'administrator' } as Member,
      { userId: 'b', role: 'member' } as Member
    ];
    expect(applyRoleChange(solo, 'a', 'member')).toEqual({ ok: false, error: 'LAST_ADMINISTRATOR' });
    expect(applyRemoval(solo, 'a')).toEqual({ ok: false, error: 'LAST_ADMINISTRATOR' });
  });
});
