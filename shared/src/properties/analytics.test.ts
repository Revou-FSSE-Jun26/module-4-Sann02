import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  computeAnalytics,
  filterOversight,
  localDateOf,
  overdueCards,
  validateDateRange,
  type ActivityEntry,
  type AnalyticsEventKind,
  type EventCounts,
  type OversightFilter
} from '../analytics';
import { arbBoardState, arbDueDate } from '../arbitraries';
import type { BoardState, Card, CardView, Id, LocalDate } from '../types';

const DONE_AT = new Date('2030-06-01T00:00:00.000Z');
const EVENT_KINDS: AnalyticsEventKind[] = ['card_created', 'comment_created', 'done_entry', 'activity'];
const DAY_MS = 24 * 60 * 60 * 1000;
const arbValidInstant = fc.date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2035-01-01T00:00:00Z'), noInvalidDate: true });

const arbAnalyticsBoard: fc.Arbitrary<BoardState> = arbBoardState.chain((board) => {
  const cardCount = board.columns.reduce((sum, column) => sum + column.cards.length, 0);
  return fc
    .array(fc.record({ completed: fc.boolean(), deleted: fc.boolean() }), {
      minLength: cardCount,
      maxLength: cardCount
    })
    .map((states) => {
      let index = 0;
      return {
        ...board,
        columns: board.columns.map((column) => ({
          ...column,
          cards: column.cards.map((card) => {
            const state = states[index++]!;
            return {
              ...card,
              completedAt: state.completed ? DONE_AT : null,
              deletedAt: state.deleted ? DONE_AT : null
            };
          })
        }))
      };
    });
});

const allCards = (board: BoardState): Card[] => board.columns.flatMap((column) => column.cards);
const active = (card: Card): boolean => card.deletedAt === null;
const unfinished = (card: Card): boolean => card.completedAt === null;

function asViews(board: BoardState): CardView[] {
  return board.columns.flatMap((column) => column.cards.map((card, position) => ({ ...card, position })));
}

/** Test-side Board-local calendar date, separate from the analytics helper. */
function localDate(instant: Date, timeZone: string): LocalDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(instant);
  const part = (type: string) => parts.find((value) => value.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDate(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

function zeroCounts(): EventCounts {
  return { card_created: 0, comment_created: 0, done_entry: 0, activity: 0 };
}

// Feature: revotask-kanban-board, Property 56: Oversight and analytics filtering match the conjunction rule, and conflicting filters are rejected
describe('Property 56: oversight filters', () => {
  it('matches every active filter and rejects assignee plus unassigned', () => {
    fc.assert(
      fc.property(
        arbAnalyticsBoard.chain((board) => {
          const assignees = [...board.members.map((member) => member.userId), 'non-member'];
          const columns = [...board.columns.map((column) => column.id), 'missing-column'];
          return fc
            .record({
              assigneeId: fc.option(fc.constantFrom(...assignees), { nil: undefined }),
              columnId: fc.option(fc.constantFrom(...columns), { nil: undefined }),
              overdue: fc.option(fc.constant(true), { nil: undefined }),
              unassigned: fc.option(fc.constant(true), { nil: undefined }),
              now: arbValidInstant
            })
            .map(({ assigneeId, columnId, overdue, unassigned, now }) => ({
              board,
              now,
              cards: asViews(board),
              filter: {
                ...(assigneeId === undefined ? {} : { assigneeId }),
                ...(columnId === undefined ? {} : { columnId }),
                ...(overdue === undefined ? {} : { overdue }),
                ...(unassigned === undefined ? {} : { unassigned }),
                timeZone: board.timeZone
              } satisfies OversightFilter
            }));
        }),
        ({ board, now, cards, filter }) => {
          const result = filterOversight(cards, filter, now);
          if (filter.assigneeId !== undefined && filter.unassigned === true) {
            expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
            return;
          }

          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const today = localDate(now, board.timeZone);
          const expected = cards.filter((card) => {
            if (!active(card)) return false;
            if (filter.assigneeId !== undefined && card.assigneeId !== filter.assigneeId) return false;
            if (filter.columnId !== undefined && card.columnId !== filter.columnId) return false;
            if (filter.unassigned === true && card.assigneeId !== null) return false;
            if (filter.overdue === true && !(unfinished(card) && card.dueDate !== null && card.dueDate < today)) return false;
            return true;
          });
          expect(result.value).toEqual(expected);
        },
      ),
      { numRuns: 100 }
    );
  });
});

// Feature: revotask-kanban-board, Property 57: Per-column and per-user analytics counts are exhaustive and cross-check
describe('Property 57: analytics counts are exhaustive', () => {
  it('includes zero buckets and balances assigned plus unassigned unfinished cards', () => {
    fc.assert(
      fc.property(arbAnalyticsBoard, arbValidInstant, (board, now) => {
        const analytics = computeAnalytics(board, [], undefined, now);
        const cards = allCards(board).filter(active);
        const unfinishedCards = cards.filter(unfinished);
        const expectedColumnCounts = Object.fromEntries(
          board.columns.filter((column) => column.deletedAt === null).map((column) => [
            column.id,
            column.cards.filter(active).length
          ])
        );

        expect(analytics.cardsPerColumn).toEqual(expectedColumnCounts);
        expect(analytics.totalActiveCards).toBe(cards.length);
        expect(Object.values(analytics.cardsPerColumn).reduce((sum, count) => sum + count, 0)).toBe(cards.length);
        expect(Object.keys(analytics.unfinishedAssignedPerUser).sort()).toEqual(
          board.members.map((member) => member.userId).sort()
        );
        for (const member of board.members) {
          expect(analytics.unfinishedAssignedPerUser[member.userId]).toBe(
            unfinishedCards.filter((card) => card.assigneeId === member.userId).length
          );
        }
        expect(analytics.unfinishedUnassigned).toBe(unfinishedCards.filter((card) => card.assigneeId === null).length);
        expect(
          Object.values(analytics.unfinishedAssignedPerUser).reduce((sum, count) => sum + count, 0) +
            analytics.unfinishedUnassigned
        ).toBe(unfinishedCards.length);
      }),
      { numRuns: 100 }
    );
  });
});

// Feature: revotask-kanban-board, Property 58: Overdue count matches the pure overdue predicate
describe('Property 58: overdue analytics', () => {
  it('counts active unfinished cards due before the Board-local date', () => {
    fc.assert(
      fc.property(arbAnalyticsBoard, arbValidInstant, (board, now) => {
        const today = localDate(now, board.timeZone);
        const expected = allCards(board).filter(
          (card) => active(card) && unfinished(card) && card.dueDate !== null && card.dueDate < today
        );
        const analytics = computeAnalytics(board, [], undefined, now);

        expect(analytics.overdueCount).toBe(expected.length);
        expect(overdueCards(board, today).map((card) => card.id)).toEqual(expected.map((card) => card.id));
      }),
      { numRuns: 100 }
    );
  });
});

// Feature: revotask-kanban-board, Property 59: Date-range analytics counts match the half-open interval exactly
describe('Property 59: date-range analytics', () => {
  it('counts events in the inclusive UTC date range and groups actors exactly', () => {
    fc.assert(
      fc.property(
        arbAnalyticsBoard.chain((initialBoard) =>
          arbDueDate.chain((from) =>
            fc.integer({ min: 0, max: 30 }).chain((span) => {
              const board = { ...initialBoard, timeZone: 'UTC' };
              const range = { from, to: shiftDate(from, span) };
              const startMs = Date.parse(`${range.from}T00:00:00.000Z`);
              const endMs = Date.parse(`${shiftDate(range.to, 1)}T00:00:00.000Z`);
              const duration = endMs - startMs;
              const actorIds: Array<Id | null> = [...board.members.map((member) => member.userId), 'departed-actor', null];
              const actorAt = (n: number) => actorIds[n % actorIds.length]!;
              const edges: ActivityEntry[] = [-1, 0, 1, duration - 1, duration, duration + 1].map(
                (offset, index) => ({
                  kind: EVENT_KINDS[index % EVENT_KINDS.length]!,
                  actorId: actorAt(index),
                  occurredAt: new Date(startMs + offset)
                })
              );
              edges.push({
                kind: 'activity',
                actorId: 'departed-actor',
                occurredAt: new Date(startMs + Math.floor(duration / 2))
              });
              return fc
                .array(
                  fc.record({
                    kind: fc.constantFrom(...EVENT_KINDS),
                    actorPick: fc.nat(),
                    offset: fc.integer({ min: -1, max: duration + 1 })
                  }),
                  { maxLength: 30 }
                )
                .map((rows) => ({
                  board,
                  range,
                  startMs,
                  endMs,
                  edges,
                  events: [
                    ...edges,
                    ...rows.map((row): ActivityEntry => ({
                      kind: row.kind,
                      actorId: actorAt(row.actorPick),
                      occurredAt: new Date(startMs + row.offset)
                    }))
                  ]
                }));
            })
          )
        ),
        ({ board, range, startMs, endMs, events }) => {
          const inRange = events.filter((event) => event.occurredAt.getTime() >= startMs && event.occurredAt.getTime() < endMs);
          const expected = zeroCounts();
          const expectedPerActor: Record<Id, EventCounts> = {};
          const expectedSystem = zeroCounts();
          for (const member of board.members) expectedPerActor[member.userId] = zeroCounts();
          for (const event of inRange) {
            expected[event.kind]++;
            if (event.actorId === null) expectedSystem[event.kind]++;
            else (expectedPerActor[event.actorId] ??= zeroCounts())[event.kind]++;
          }

          const result = computeAnalytics(board, events, range, new Date('2031-01-01T00:00:00Z'));
          expect(result.eventCounts).toEqual(expected);
          expect(result.eventCountsPerActor).toEqual(expectedPerActor);
          expect(result.systemEventCounts).toEqual(expectedSystem);
          expect(result.eventCountsPerActor).toHaveProperty('departed-actor');
        },
      ),
      { numRuns: 100 }
    );
  });
});

// Feature: revotask-kanban-board, Property 60: Invalid or reversed analytics date ranges are rejected
describe('Property 60: invalid analytics date ranges', () => {
  it('rejects missing, malformed, and reversed bounds with field details', () => {
    const validDate = '2032-06-15';
    for (const [from, to, field] of [
      [undefined, validDate, 'from'],
      [validDate, undefined, 'to'],
      ['', validDate, 'from'],
      [validDate, '', 'to'],
      ['2023-02-29', validDate, 'from'],
      [validDate, '2024-13-01', 'to']
    ] as const) {
      const result = validateDateRange(from, to);
      expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
      if (!result.ok) expect(result.error.fields).toHaveProperty(field);
    }

    fc.assert(
      fc.property(arbDueDate, fc.integer({ min: 1, max: 365 }), (from, distance) => {
        const to = shiftDate(from, -distance);
        const result = validateDateRange(from, to);
        expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
        if (!result.ok) expect(result.error.fields).toHaveProperty('range');
      }),
      { numRuns: 100 }
    );
  });
});
