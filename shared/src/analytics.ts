import type { BoardState, Card, CardView, Id, LocalDate } from './types';
import { err, ok, type Result } from './result';
import { parseDueDate } from './validation';
import { addDays, isOverdue } from './search';

/** Analytics and oversight domain logic (R16, R17). Pure functions, no I/O. */

export type AnalyticsEventKind = 'card_created' | 'comment_created' | 'done_entry' | 'activity';

/** Immutable timestamped event. `actorId` null means a system/automated event. */
export interface ActivityEntry {
  kind: AnalyticsEventKind;
  actorId: Id | null;
  occurredAt: Date;
}

/** Inclusive date-only bounds, interpreted as Board-local calendar days. */
export interface DateRange {
  from: LocalDate;
  to: LocalDate;
}

/** Half-open UTC interval [start, end). */
export interface UtcInterval {
  start: Date;
  end: Date;
}

export type EventCounts = Record<AnalyticsEventKind, number>;

export interface Analytics {
  cardsPerColumn: Record<Id, number>;
  totalActiveCards: number;
  /** Unfinished assigned cards per current member (0 included). */
  unfinishedAssignedPerUser: Record<Id, number>;
  unfinishedUnassigned: number;
  overdueCount: number;
  /** Present only when a range was supplied. */
  eventCounts?: EventCounts;
  /** Per current member and departed (pseudonymous) actor; members with no events get zeros. */
  eventCountsPerActor?: Record<Id, EventCounts>;
  /** Events with no human actor. */
  systemEventCounts?: EventCounts;
}

export interface OversightFilter {
  assigneeId?: Id;
  columnId?: Id;
  overdue?: boolean;
  unassigned?: boolean;
  /** Board IANA zone; required to evaluate `overdue`. */
  timeZone?: string;
}

export type AnalyticsValidationError = {
  code: 'VALIDATION_ERROR';
  message: string;
  fields: Record<string, string>;
};

const validation = (fields: Record<string, string>): AnalyticsValidationError => ({
  code: 'VALIDATION_ERROR',
  message: Object.values(fields)[0]!,
  fields
});

/* ------------------------------ time zones ------------------------------ */

/** Board-local calendar date (YYYY-MM-DD) of an instant in the IANA zone. */
export function localDateOf(instant: Date, timeZone: string): LocalDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(instant);
}

/** Offset (ms) of the zone from UTC at the given instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(instant);
  const get = (t: string): number => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** UTC instant of 00:00 on the local calendar date in the zone. */
export function localMidnightUtc(date: LocalDate, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y!, m! - 1, d!);
  let guess = wall - zoneOffsetMs(new Date(wall), timeZone);
  guess = wall - zoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/* ------------------------------ validation ------------------------------ */

/**
 * R17.4, R17.8, R17.10: both bounds required and valid dates; end must not precede start.
 * Returns the inclusive range on success.
 */
export function validateDateRange(
  from: string | undefined,
  to: string | undefined
): Result<DateRange, AnalyticsValidationError> {
  const fields: Record<string, string> = {};
  let f: LocalDate | null = null;
  let t: LocalDate | null = null;
  if (from === undefined || from === '') fields.from = 'Start date is required';
  else if ((f = parseDueDate(from)) === null) fields.from = 'Start date is not a valid date';
  if (to === undefined || to === '') fields.to = 'End date is required';
  else if ((t = parseDueDate(to)) === null) fields.to = 'End date is not a valid date';
  if (Object.keys(fields).length > 0) return err(validation(fields));
  if (t! < f!) return err(validation({ range: 'End date must not be earlier than start date' }));
  return ok({ from: f!, to: t! });
}

/** Inclusive Board-local days mapped to the half-open UTC interval [start, end). */
export function rangeToUtcInterval(range: DateRange, timeZone: string): UtcInterval {
  return {
    start: localMidnightUtc(range.from, timeZone),
    end: localMidnightUtc(addDays(range.to, 1), timeZone)
  };
}

/** R16.3 / R12.3: assignee plus unassigned is a validation error. */
export function validateOversightFilter(f: OversightFilter): Result<OversightFilter, AnalyticsValidationError> {
  if (f.assigneeId !== undefined && f.unassigned === true) {
    return err(validation({ unassigned: 'Cannot combine assignee with unassigned' }));
  }
  return ok(f);
}

/* -------------------------------- overdue -------------------------------- */

const activeCards = (board: BoardState): Card[] =>
  board.columns.filter((c) => c.deletedAt === null).flatMap((c) => c.cards.filter((k) => k.deletedAt === null));

/** Active, unfinished cards whose due date is before the Board-local date (R17.3). */
export function overdueCards(board: BoardState, boardLocalDate: LocalDate): Card[] {
  return activeCards(board).filter((c) => isOverdue(c, boardLocalDate));
}

/* -------------------------------- oversight ------------------------------- */

/**
 * R16.2/16.3: cards matching every supplied filter; conflicting assignee+unassigned is rejected.
 * Soft-deleted cards are never returned (R16.6).
 */
export function filterOversight(
  cards: CardView[],
  f: OversightFilter,
  now: Date
): Result<CardView[], AnalyticsValidationError> {
  const valid = validateOversightFilter(f);
  if (!valid.ok) return valid;
  const today = f.timeZone !== undefined ? localDateOf(now, f.timeZone) : undefined;
  return ok(
    cards.filter((c) => {
      if (c.deletedAt !== null) return false;
      if (f.assigneeId !== undefined && c.assigneeId !== f.assigneeId) return false;
      if (f.columnId !== undefined && c.columnId !== f.columnId) return false;
      if (f.unassigned === true && c.assigneeId !== null) return false;
      if (f.overdue === true && !isOverdue(c, today)) return false;
      return true;
    })
  );
}

/* -------------------------------- analytics ------------------------------- */

const zeroCounts = (): EventCounts => ({ card_created: 0, comment_created: 0, done_entry: 0, activity: 0 });

/** R17.1-17.6. `activity` entries are counted only inside the half-open interval of `range`. */
export function computeAnalytics(
  board: BoardState,
  activity: ActivityEntry[],
  range: DateRange | undefined,
  now: Date
): Analytics {
  const cards = activeCards(board);
  const today = localDateOf(now, board.timeZone);

  const cardsPerColumn: Record<Id, number> = {};
  for (const col of board.columns) {
    if (col.deletedAt === null) cardsPerColumn[col.id] = col.cards.filter((k) => k.deletedAt === null).length;
  }

  const unfinishedAssignedPerUser: Record<Id, number> = {};
  for (const m of board.members) unfinishedAssignedPerUser[m.userId] = 0;
  let unfinishedUnassigned = 0;
  for (const c of cards) {
    if (c.completedAt !== null) continue;
    if (c.assigneeId === null) unfinishedUnassigned++;
    else if (c.assigneeId in unfinishedAssignedPerUser) unfinishedAssignedPerUser[c.assigneeId]!++;
  }

  const result: Analytics = {
    cardsPerColumn,
    totalActiveCards: cards.length,
    unfinishedAssignedPerUser,
    unfinishedUnassigned,
    overdueCount: overdueCards(board, today).length
  };

  if (range !== undefined) {
    const { start, end } = rangeToUtcInterval(range, board.timeZone);
    const total = zeroCounts();
    const system = zeroCounts();
    const perActor: Record<Id, EventCounts> = {};
    for (const m of board.members) perActor[m.userId] = zeroCounts();
    for (const e of activity) {
      const t = e.occurredAt.getTime();
      if (t < start.getTime() || t >= end.getTime()) continue;
      total[e.kind]++;
      if (e.actorId === null) system[e.kind]++;
      else (perActor[e.actorId] ??= zeroCounts())[e.kind]++;
    }
    result.eventCounts = total;
    result.eventCountsPerActor = perActor;
    result.systemEventCounts = system;
  }
  return result;
}
