import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

/** Anything that can run a query: a Pool or a transaction-bound client. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
}

/** Runs `fn` in one transaction: COMMIT on success, ROLLBACK and rethrow on any error. */
export async function withTransaction<T>(pool: Pick<Pool, 'connect'>, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Connection is likely broken; the original error is more useful.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Base class for repositories: bound to a Pool or to the client of an open transaction. */
export abstract class Repository {
  constructor(protected readonly db: Queryable) {}

  protected async many<R extends QueryResultRow>(text: string, values: unknown[] = []): Promise<R[]> {
    return (await this.db.query<R>(text, values)).rows;
  }

  protected async maybeOne<R extends QueryResultRow>(text: string, values: unknown[] = []): Promise<R | null> {
    return (await this.db.query<R>(text, values)).rows[0] ?? null;
  }
}
