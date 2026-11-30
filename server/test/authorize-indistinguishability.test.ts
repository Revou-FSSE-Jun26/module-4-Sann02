import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { authorizeBoardAccess } from '../src/app/authorize.js';
import { HttpError } from '../src/app/http-error.js';

function boardDb(exists: boolean) {
  return {
    async query(text: string) {
      if (text.startsWith('SELECT id FROM boards')) {
        return { rowCount: exists ? 1 : 0, rows: exists ? [{ id: 'board' }] : [] };
      }
      if (text.startsWith('SELECT role FROM board_members')) return { rowCount: 0, rows: [] };
      throw new Error(`Unexpected query: ${text}`);
    }
  } as never;
}

async function maskedError(exists: boolean, userId: string, boardId: string) {
  try {
    await authorizeBoardAccess(boardDb(exists), userId, boardId);
    throw new Error('Expected authorization to fail');
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return { name: error.name, code: error.code, status: error.status, message: error.message, fields: error.fields };
  }
}

// Feature: revotask-kanban-board, Property 14: Non-member access is indistinguishable from a nonexistent board
describe('Property 14: non-member board access masking', () => {
  it('returns the same not-found error for a real board and a nonexistent board id', () => {
    fc.assert(
      fc.asyncProperty(fc.uuid(), fc.uuid(), async (userId, boardId) => {
        const realBoardNonMember = await maskedError(true, userId, boardId);
        const absentBoard = await maskedError(false, userId, boardId);
        expect(realBoardNonMember).toEqual({
          name: 'HttpError',
          code: 'NOT_FOUND',
          status: 404,
          message: 'Not found',
          fields: undefined
        });
        expect(realBoardNonMember).toEqual(absentBoard);
      }),
      { numRuns: 100 }
    );
  });
});
