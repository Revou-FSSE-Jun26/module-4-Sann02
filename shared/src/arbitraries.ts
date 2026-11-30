import fc from 'fast-check';
import type {
  BoardState,
  Card,
  Column,
  ImageDescriptor,
  LocalDate,
  Member,
  Role
} from './types';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Valid email: 3-254 chars, one "@", domain contains ".". */
export const arbEmail: fc.Arbitrary<string> = fc
  .tuple(
    fc.stringMatching(/^[a-z0-9]{1,20}$/),
    fc.stringMatching(/^[a-z0-9]{1,20}$/),
    fc.constantFrom('com', 'org', 'net', 'id')
  )
  .map(([local, domain, tld]) => `${local}@${domain}.${tld}`);

/** Count Unicode code points. */
const cpLen = (s: string): number => Array.from(s).length;

/** Bounded text of min..max code points, with no leading/trailing whitespace. */
export const arbBoundedText = (min: number, max: number): fc.Arbitrary<string> =>
  fc
    .string({ unit: 'binary', minLength: min, maxLength: max })
    .filter((s) => cpLen(s) >= min && cpLen(s) <= max && s.trim() === s && (min === 0 || s.trim().length > 0))
    .map((s) => s.normalize('NFC'))
    .filter((s) => cpLen(s) >= min && cpLen(s) <= max);

/** Valid display name: 1-50 code points after trim. */
export const arbDisplayName: fc.Arbitrary<string> = arbBoundedText(1, 50);

/** Date-only due date in YYYY-MM-DD form (always a real calendar date). */
export const arbDueDate: fc.Arbitrary<LocalDate> = fc
  .date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

/** Valid avatar descriptor: PNG/JPEG, <= 2,097,152 bytes, <= 1024x1024. */
export const arbImageDescriptor: fc.Arbitrary<ImageDescriptor> = fc.record({
  mimeType: fc.constantFrom('image/png' as const, 'image/jpeg' as const),
  byteLength: fc.integer({ min: 1, max: 2_097_152 }),
  width: fc.integer({ min: 1, max: 1024 }),
  height: fc.integer({ min: 1, max: 1024 })
});

const arbId: fc.Arbitrary<string> = fc.uuid();
const arbDate: fc.Arbitrary<Date> = fc.date({
  min: new Date('2020-01-01T00:00:00Z'),
  max: new Date('2030-01-01T00:00:00Z'),
  noInvalidDate: true
});

/**
 * Membership set: 1-20 distinct members with at least one administrator.
 */
export const arbMembershipSet: fc.Arbitrary<Member[]> = fc
  .uniqueArray(arbId, { minLength: 1, maxLength: 20 })
  .chain((ids) =>
    fc
      .tuple(
        fc.array(fc.constantFrom<Role>('member', 'administrator'), {
          minLength: ids.length,
          maxLength: ids.length
        }),
        fc.array(arbDate, { minLength: ids.length, maxLength: ids.length }),
        fc.nat({ max: ids.length - 1 })
      )
      .map(([roles, dates, adminIdx]) =>
        ids.map((userId, i): Member => ({
          userId,
          role: i === adminIdx ? 'administrator' : roles[i]!,
          joinedAt: dates[i]!
        }))
      )
  );

/** Strictly ascending distinct rank keys (fixed-width base-62, "C"-collation ordered). */
const RANK_WIDTH = 16;
const RANK_CEILING = 62n ** BigInt(RANK_WIDTH) - 1n;
const encodeRank = (value: bigint): string => {
  let rest = value;
  let key = '';
  for (let i = 0; i < RANK_WIDTH; i++) {
    key = BASE62[Number(rest % 62n)]! + key;
    rest /= 62n;
  }
  return key;
};
/** Evenly spaced 16-char keys, matching position.ts's alphabet and width. */
const rankKeys = (n: number): string[] => {
  const step = RANK_CEILING / BigInt(n + 1);
  return Array.from({ length: n }, (_, i) => encodeRank(step * BigInt(i + 1)));
};

/**
 * Board state: unique ids, ascending unique rank keys per list, at most one
 * Done column, assignees drawn from members, no soft-deleted rows.
 */
export const arbBoardState: fc.Arbitrary<BoardState> = fc
  .tuple(
    arbId,
    arbMembershipSet,
    fc.constantFrom('Asia/Jakarta', 'UTC', 'America/New_York', 'Europe/London'),
    fc.array(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 5 }),
    fc.option(fc.nat({ max: 4 }), { nil: null }),
    arbDate
  )
  .chain(([boardId, members, timeZone, cardCounts, doneIdx, now]) => {
    const total = cardCounts.reduce((a, b) => a + b, 0);
    return fc
      .tuple(
        fc.uniqueArray(arbId, { minLength: cardCounts.length, maxLength: cardCounts.length }),
        fc.uniqueArray(arbId, { minLength: total, maxLength: total }),
        fc.array(arbBoundedText(1, 20), { minLength: cardCounts.length, maxLength: cardCounts.length }),
        fc.array(arbBoundedText(1, 50), { minLength: total, maxLength: total }),
        fc.array(fc.option(arbDueDate, { nil: null }), { minLength: total, maxLength: total }),
        fc.array(fc.option(fc.nat({ max: members.length - 1 }), { nil: null }), {
          minLength: total,
          maxLength: total
        })
      )
      .map(([colIds, cardIds, colNames, titles, dues, assignees]) => {
        const colKeys = rankKeys(cardCounts.length);
        let k = 0;
        const columns: Column[] = cardCounts.map((count, ci) => {
          const cKeys = rankKeys(count);
          const cards: Card[] = Array.from({ length: count }, (_, i): Card => {
            const idx = k++;
            const a = assignees[idx];
            const creator = members[idx % members.length]!.userId;
            return {
              id: cardIds[idx]!,
              columnId: colIds[ci]!,
              rankKey: cKeys[i]!,
              title: titles[idx]!,
              description: '',
              dueDate: dues[idx] ?? null,
              assigneeId: a == null ? null : members[a]!.userId,
              creatorId: creator,
              creatorPseudonym: null,
              contentVersion: 1,
              placementVersion: 1,
              completedAt: null,
              deletedAt: null,
              createdAt: now,
              updatedAt: now
            };
          });
          return {
            id: colIds[ci]!,
            // Suffix with index so names stay unique case-insensitively.
            name: `${colNames[ci]!}#${ci}`,
            rankKey: colKeys[ci]!,
            isDone: doneIdx !== null && doneIdx % cardCounts.length === ci,
            deletedAt: null,
            cards
          };
        });
        return { id: boardId, timeZone, deletedAt: null, columns, members };
      });
  });
