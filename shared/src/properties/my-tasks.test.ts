import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  filterMyTasks,
  sortMyTasks,
  sortMyTasksByBoard,
  type MyTasksStatus,
  type TaskView
} from '../search';
import type { Id, LocalDate } from '../types';

// Feature: revotask-kanban-board, Property 47: My Tasks returns exactly the caller's current assignments, correctly sorted and filtered
// **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**

const ME = 'user-me';
const OTHER = 'user-other';
const BOARDS = ['b1', 'b2', 'b3'] as const;

/** Independent date arithmetic (does not use the implementation's addDays). */
const shift = (d: LocalDate, n: number): LocalDate => {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (day ?? 1) + n));
  const p = (x: number, w: number): string => String(x).padStart(w, '0');
  return `${p(t.getUTCFullYear(), 4)}-${p(t.getUTCMonth() + 1, 2)}-${p(t.getUTCDate(), 2)}`;
};

const arbToday: fc.Arbitrary<LocalDate> = fc
  .date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2098-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const arbTodayMap: fc.Arbitrary<Map<Id, LocalDate>> = fc
  .tuple(arbToday, arbToday, arbToday)
  .map(([a, b, c]) => new Map<Id, LocalDate>([['b1', a], ['b2', b], ['b3', c]]));

// Due dates cluster around the board's "today" so every boundary (-1, 0, +7, +8) is hit often.
const arbTask = (today: ReadonlyMap<Id, LocalDate>, i: number): fc.Arbitrary<TaskView> =>
  fc
    .record({
      boardId: fc.constantFrom(...BOARDS),
      offset: fc.option(fc.constantFrom(-400, -2, -1, 0, 1, 3, 6, 7, 8, 9, 400), { nil: null }),
      title: fc.constantFrom('a', 'b', 'B', 'ä', 'z', ''),
      assigneeId: fc.constantFrom<Id | null>(ME, ME, OTHER, null),
      completed: fc.boolean(),
      deleted: fc.boolean(),
      colRank: fc.constantFrom('a', 'b', 'c'),
      rank: fc.constantFrom('m', 'n', 'o'),
      boardName: fc.constantFrom('Alpha', 'Beta', 'alpha', 'Beta')
    })
    .map((r): TaskView => {
      const base = today.get(r.boardId) ?? '2024-01-01';
      return {
        id: `card-${String(i).padStart(3, '0')}`,
        columnId: `col-${r.boardId}`,
        rankKey: r.rank,
        title: r.title,
        description: '',
        dueDate: r.offset === null ? null : shift(base, r.offset),
        assigneeId: r.assigneeId,
        creatorId: null,
        creatorPseudonym: null,
        contentVersion: 1,
        placementVersion: 1,
        completedAt: r.completed ? new Date(0) : null,
        deletedAt: r.deleted ? new Date(0) : null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
        position: 0,
        boardId: r.boardId,
        boardName: r.boardName,
        columnName: 'col',
        columnRank: r.colRank
      };
    });

const arbScenario = arbTodayMap.chain((today) =>
  fc
    .integer({ min: 0, max: 25 })
    .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => arbTask(today, i))))
    .map((tasks) => ({ today, tasks: tasks as TaskView[] }))
);

const ids = (ts: TaskView[]): Id[] => ts.map((t) => t.id);

// Test-side reference for "caller's current assignments": active cards assigned to ME
// on boards where ME is currently a member.
const myAssignments = (all: TaskView[], memberOf: ReadonlySet<Id>): TaskView[] =>
  all.filter((t) => t.deletedAt === null && t.assigneeId === ME && memberOf.has(t.boardId));

describe('Property 47: My Tasks', () => {
  it('due-date sort: permutation, ascending dates, null dates last, ties by title then id', () => {
    fc.assert(
      fc.property(arbScenario, ({ tasks }) => {
        const snap = structuredClone(tasks);
        const out = sortMyTasks(tasks);
        expect(tasks).toEqual(snap); // input not mutated
        expect(ids(out).sort()).toEqual(ids(tasks).sort());
        for (let i = 1; i < out.length; i++) {
          const a = out[i - 1];
          const b = out[i];
          if (a === undefined || b === undefined) throw new Error('unreachable');
          if (a.dueDate === null) {
            expect(b.dueDate).toBeNull();
          } else if (b.dueDate !== null) {
            expect(a.dueDate <= b.dueDate).toBe(true);
          }
          if (a.dueDate === b.dueDate) {
            const byTitle = a.title === b.title ? 0 : lexCodePoints(a.title, b.title);
            expect(byTitle <= 0).toBe(true);
            if (byTitle === 0) expect(a.id < b.id).toBe(true);
          }
        }
      }),
      { numRuns: 200 }
    );
  });

  it('due-date sort is independent of input order', () => {
    fc.assert(
      fc.property(
        arbScenario.chain((s) => fc.tuple(fc.constant(s), fc.shuffledSubarray(s.tasks, { minLength: s.tasks.length }))),
        ([{ tasks }, shuffled]) => {
          expect(ids(sortMyTasks(shuffled))).toEqual(ids(sortMyTasks(tasks)));
        }
      ),
      { numRuns: 100 }
    );
  });

  it('default board order sorts by board name, board id, column rank, card rank, card id', () => {
    fc.assert(
      fc.property(arbScenario, ({ tasks }) => {
        const out = sortMyTasksByBoard(tasks);
        expect(ids(out).sort()).toEqual(ids(tasks).sort());
        const key = (t: TaskView): string[] => [t.boardName, t.boardId, t.columnRank, t.rankKey, t.id];
        for (let i = 1; i < out.length; i++) {
          const a = out[i - 1];
          const b = out[i];
          if (a === undefined || b === undefined) throw new Error('unreachable');
          const ka = key(a);
          const kb = key(b);
          let d = 0;
          for (let j = 0; j < ka.length && d === 0; j++) d = lexCodePoints(ka[j] ?? '', kb[j] ?? '');
          expect(d <= 0).toBe(true);
        }
      }),
      { numRuns: 200 }
    );
  });

  it('overdue and due7 match the date-only rules in each board\'s local date', () => {
    fc.assert(
      fc.property(arbScenario, fc.constantFrom<MyTasksStatus>('overdue', 'due7'), ({ today, tasks }, status) => {
        const snap = structuredClone(tasks);
        const out = filterMyTasks(tasks, status, today);
        expect(tasks).toEqual(snap);
        const expected = tasks.filter((t) => {
          const td = today.get(t.boardId);
          if (td === undefined || t.dueDate === null || t.completedAt !== null || t.deletedAt !== null) return false;
          return status === 'overdue'
            ? t.dueDate < td
            : t.dueDate >= td && t.dueDate <= shift(td, 7);
        });
        expect(ids(out)).toEqual(ids(expected));
      }),
      { numRuns: 300 }
    );
  });

  it('no status keeps every task', () => {
    fc.assert(
      fc.property(arbScenario, ({ today, tasks }) => {
        expect(ids(filterMyTasks(tasks, undefined, today))).toEqual(ids(tasks));
      }),
      { numRuns: 50 }
    );
  });

  it('a card due today becomes overdue at the next local midnight', () => {
    fc.assert(
      fc.property(arbScenario, ({ today, tasks }) => {
        const tomorrow = new Map<Id, LocalDate>([...today].map(([k, v]) => [k, shift(v, 1)]));
        for (const t of tasks) {
          const [o0] = filterMyTasks([t], 'overdue', today);
          const [o1] = filterMyTasks([t], 'overdue', tomorrow);
          if (t.dueDate === today.get(t.boardId) && t.completedAt === null && t.deletedAt === null) {
            expect(o0).toBeUndefined();
            expect(o1?.id).toBe(t.id);
          }
        }
      }),
      { numRuns: 100 }
    );
  });

  it('after removal from a board, its cards are excluded; remaining list is sorted and filtered', () => {
    fc.assert(
      fc.property(
        arbScenario,
        fc.subarray([...BOARDS]),
        fc.constantFrom<MyTasksStatus | undefined>(undefined, 'overdue', 'due7'),
        ({ today, tasks }, memberBoards, status) => {
          const member = new Set<Id>(memberBoards);
          const mine = myAssignments(tasks, member);
          const result = sortMyTasks(filterMyTasks(mine, status, today));
          for (const t of result) {
            expect(t.assigneeId).toBe(ME);
            expect(member.has(t.boardId)).toBe(true);
            expect(t.deletedAt).toBeNull();
          }
          // Removing a board's membership drops exactly that board's cards.
          for (const b of BOARDS) {
            const without = new Set(member);
            without.delete(b);
            const after = sortMyTasks(filterMyTasks(myAssignments(tasks, without), status, today));
            expect(ids(after)).toEqual(ids(result.filter((t) => t.boardId !== b)));
          }
        }
      ),
      { numRuns: 150 }
    );
  });
});

/** Code-point lexicographic comparison (UTF-8 byte order). */
function lexCodePoints(a: string, b: string): number {
  const x = [...a].map((c) => c.codePointAt(0) ?? 0);
  const y = [...b].map((c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return x.length === y.length ? 0 : x.length < y.length ? -1 : 1;
}
