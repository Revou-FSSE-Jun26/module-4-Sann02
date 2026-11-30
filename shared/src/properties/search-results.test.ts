import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  fingerprint,
  paginate,
  searchCards,
  validateSearchQuery,
  boardOrderTuple,
  type SearchCardView,
  type SearchQuery
} from '../search';

// Feature: revotask-kanban-board, Property 44: Search results are exactly the matching, authorized cards in the defined order
// **Validates: Requirements 12.1, 12.2, 12.3, 12.4**

const T0 = new Date('2031-01-01T00:00:00Z');

/* ------------------------------- generators ------------------------------- */

const CHARS = ['a', 'A', 'b', 'B', 'é', 'É', 'e\u0301', '%', '_', '!', ' ', 'x'];
const arbText = (max: number) =>
  fc.array(fc.constantFrom(...CHARS), { maxLength: max }).map((a) => a.join(''));

const DAYS = Array.from({ length: 20 }, (_, i) => `2031-01-${String(i + 1).padStart(2, '0')}`);
const arbDate = fc.constantFrom(...DAYS);
const USERS = ['u1', 'u2', 'u3'];
// Ranks / names / ids are ASCII so JS `<` equals bytewise order.
const arbRank = fc.constantFrom('a', 'b', 'c', 'd');
const arbBoardName = fc.constantFrom('Alpha', 'Beta', 'alpha', 'Zed');

interface Fixture {
  cards: SearchCardView[];
  today: Map<string, string>;
  columnIds: string[];
  boardIds: string[];
}

const arbFixture: fc.Arbitrary<Fixture> = fc
  .record({
    boards: fc.array(fc.record({ name: arbBoardName, today: arbDate, cols: fc.array(arbRank, { minLength: 1, maxLength: 3 }) }), {
      minLength: 1,
      maxLength: 3
    }),
    cards: fc.array(
      fc.record({
        boardPick: fc.nat(100),
        colPick: fc.nat(100),
        rank: arbRank,
        title: arbText(6),
        description: arbText(8),
        due: fc.option(arbDate, { nil: null }),
        assignee: fc.option(fc.constantFrom(...USERS), { nil: null }),
        done: fc.boolean(),
        deleted: fc.boolean()
      }),
      { maxLength: 120 }
    )
  })
  .map(({ boards, cards }) => {
    const today = new Map<string, string>();
    const cols: { boardId: string; boardName: string; id: string; rank: string }[] = [];
    boards.forEach((b, bi) => {
      const boardId = `b${bi}`;
      today.set(boardId, b.today);
      b.cols.forEach((r, ci) => cols.push({ boardId, boardName: b.name, id: `${boardId}c${ci}`, rank: r }));
    });
    const out: SearchCardView[] = cards.map((c, i) => {
      const board = boards[c.boardPick % boards.length]!;
      const bIdx = boards.indexOf(board);
      const inBoard = cols.filter((x) => x.boardId === `b${bIdx}`);
      const col = inBoard[c.colPick % inBoard.length]!;
      return {
        id: `card${String(i).padStart(3, '0')}`,
        columnId: col.id,
        rankKey: c.rank,
        title: c.title,
        description: c.description,
        dueDate: c.due,
        assigneeId: c.assignee,
        creatorId: null,
        creatorPseudonym: null,
        contentVersion: 1,
        placementVersion: 1,
        completedAt: c.done ? T0 : null,
        deletedAt: c.deleted ? T0 : null,
        createdAt: T0,
        updatedAt: T0,
        position: 0,
        boardId: col.boardId,
        boardName: col.boardName,
        columnName: 'col',
        columnRank: col.rank
      };
    });
    return { cards: out, today, columnIds: cols.map((c) => c.id), boardIds: [...today.keys()] };
  });

const arbQueryRaw = fc.record({
  termMode: fc.constantFrom('random', 'fromCard', 'empty'),
  termRandom: arbText(3),
  cardPick: fc.nat(1000),
  start: fc.nat(10),
  len: fc.integer({ min: 1, max: 4 }),
  swapCase: fc.boolean(),
  assignee: fc.option(fc.constantFrom(...USERS), { nil: undefined }),
  colPick: fc.option(fc.nat(100), { nil: undefined }),
  boardPick: fc.option(fc.nat(100), { nil: undefined }),
  dueFrom: fc.option(arbDate, { nil: undefined }),
  dueTo: fc.option(arbDate, { nil: undefined }),
  overdue: fc.boolean(),
  due7: fc.boolean(),
  unassigned: fc.boolean()
});

type RawQuery = typeof arbQueryRaw extends fc.Arbitrary<infer T> ? T : never;

function buildQuery(fx: Fixture, r: RawQuery): SearchQuery {
  let term = '';
  if (r.termMode === 'random') term = r.termRandom;
  else if (r.termMode === 'fromCard' && fx.cards.length > 0) {
    const c = fx.cards[r.cardPick % fx.cards.length]!;
    const chars = Array.from(r.cardPick % 2 === 0 ? c.title + c.description : c.description + c.title);
    const slice = chars.slice(r.start % (chars.length + 1), r.start % (chars.length + 1) + r.len).join('');
    term = r.swapCase ? slice.toUpperCase() : slice;
  }
  const q: SearchQuery = { term };
  if (r.assignee !== undefined && !r.unassigned) q.assigneeId = r.assignee;
  if (r.colPick !== undefined) q.columnId = fx.columnIds[r.colPick % fx.columnIds.length]!;
  if (r.boardPick !== undefined) q.boardId = fx.boardIds[r.boardPick % fx.boardIds.length]!;
  if (r.dueFrom !== undefined) q.dueFrom = r.dueFrom;
  if (r.dueTo !== undefined) q.dueTo = r.dueTo;
  if (r.overdue) q.overdue = true;
  if (r.due7) q.due7 = true;
  if (r.unassigned) q.unassigned = true;
  return q;
}

const arbCase = fc
  .record({ fx: arbFixture, raw: arbQueryRaw })
  .map(({ fx, raw }) => ({ fx, q: buildQuery(fx, raw) }))
  .filter(({ q }) => validateSearchQuery(q).ok);

/* --------------------------------- oracle --------------------------------- */

const fold = (s: string): string => s.normalize('NFC').toLowerCase();
const dayNum = (d: string): number => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

function oracleMatches(c: SearchCardView, q: SearchQuery, today: Map<string, string>): boolean {
  if (c.deletedAt !== null) return false;
  if (q.boardId !== undefined && c.boardId !== q.boardId) return false;
  const term = fold(q.term);
  if (term !== '' && !fold(c.title).includes(term) && !fold(c.description).includes(term)) return false;
  if (q.assigneeId !== undefined && c.assigneeId !== q.assigneeId) return false;
  if (q.unassigned === true && c.assigneeId !== null) return false;
  if (q.columnId !== undefined && c.columnId !== q.columnId) return false;
  if (q.dueFrom !== undefined && (c.dueDate === null || dayNum(c.dueDate) < dayNum(q.dueFrom))) return false;
  if (q.dueTo !== undefined && (c.dueDate === null || dayNum(c.dueDate) > dayNum(q.dueTo))) return false;
  const t = today.get(c.boardId)!;
  const open = c.completedAt === null && c.dueDate !== null;
  if (q.overdue === true && !(open && dayNum(c.dueDate!) < dayNum(t))) return false;
  if (q.due7 === true && !(open && dayNum(c.dueDate!) >= dayNum(t) && dayNum(c.dueDate!) <= dayNum(t) + 7)) {
    return false;
  }
  return true;
}

const key = (c: SearchCardView): string[] => [c.boardName, c.boardId, c.columnRank, c.rankKey, c.id];
function cmpKey(a: SearchCardView, b: SearchCardView): number {
  const ka = key(a);
  const kb = key(b);
  for (let i = 0; i < ka.length; i++) {
    const x = ka[i]!;
    const y = kb[i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/* ---------------------------------- tests --------------------------------- */

describe('Property 44: search results are exactly the matching, authorized cards in the defined order', () => {
  it('returns exactly the matching cards (term + every filter), in board/column/card order', () => {
    fc.assert(
      fc.property(arbCase, ({ fx, q }) => {
        const snapshot = structuredClone(fx.cards);
        const result = searchCards(fx.cards, q, fx.today);

        const expected = fx.cards.filter((c) => oracleMatches(c, q, fx.today)).sort(cmpKey);
        expect(result.map((c) => c.id)).toEqual(expected.map((c) => c.id));

        // Results are the caller-supplied cards (no foreign or deleted cards), unchanged.
        const inputIds = new Set(fx.cards.map((c) => c.id));
        for (const c of result) {
          expect(inputIds.has(c.id)).toBe(true);
          expect(c.deletedAt).toBeNull();
        }
        expect(fx.cards).toEqual(snapshot);
      }),
      { numRuns: 200 }
    );
  });

  it('treats the term as a literal case-folded substring (%, _, ! are not wildcards)', () => {
    fc.assert(
      fc.property(arbFixture, fc.constantFrom('%', '_', '!', 'a%', '_b', '!!'), (fx, term) => {
        const result = searchCards(fx.cards, { term }, fx.today);
        for (const c of result) {
          const f = term.toLowerCase();
          expect(c.title.toLowerCase().includes(f) || c.description.toLowerCase().includes(f)).toBe(true);
        }
        const expected = fx.cards.filter((c) => oracleMatches(c, { term }, fx.today)).map((c) => c.id);
        expect(new Set(result.map((c) => c.id))).toEqual(new Set(expected));
      }),
      { numRuns: 100 }
    );
  });

  it('returns an empty list, not an error, when nothing matches', () => {
    fc.assert(
      fc.property(arbFixture, (fx) => {
        expect(searchCards(fx.cards, { term: 'zzzz-no-such-text' }, fx.today)).toEqual([]);
        expect(searchCards([], { term: 'a' }, fx.today)).toEqual([]);
      }),
      { numRuns: 50 }
    );
  });

  it('concatenated pages equal the ordered result set, with no duplicates or gaps', () => {
    fc.assert(
      fc.property(arbCase, fc.integer({ min: 1, max: 60 }), ({ fx, q }, pageSize) => {
        const result = searchCards(fx.cards, q, fx.today);
        const fp = fingerprint({ ...q });
        const collected: string[] = [];
        let cursor: Parameters<typeof paginate<SearchCardView>>[1];
        for (let guard = 0; guard < 500; guard++) {
          const page = paginate(result, cursor, pageSize, boardOrderTuple, fp);
          expect(page.ok).toBe(true);
          if (!page.ok) return;
          expect(page.value.items.length).toBeLessThanOrEqual(Math.min(pageSize, 50));
          collected.push(...page.value.items.map((c) => c.id));
          if (page.value.nextCursor === undefined) break;
          cursor = page.value.nextCursor;
        }
        expect(collected).toEqual(result.map((c) => c.id));
      }),
      { numRuns: 100 }
    );
  });

  it('rejects a cursor bound to a different query fingerprint with SEARCH_CURSOR_STALE', () => {
    fc.assert(
      fc.property(arbFixture, (fx) => {
        const all = searchCards(fx.cards, { term: '', unassigned: true }, fx.today);
        const fp = fingerprint({ unassigned: true });
        const first = paginate(all, undefined, 1, boardOrderTuple, fp);
        if (!first.ok || first.value.nextCursor === undefined) return;
        const stale = paginate(all, first.value.nextCursor, 1, boardOrderTuple, fingerprint({ unassigned: false }));
        expect(stale.ok).toBe(false);
        if (!stale.ok) expect(stale.error.code).toBe('SEARCH_CURSOR_STALE');
      }),
      { numRuns: 50 }
    );
  });
});
