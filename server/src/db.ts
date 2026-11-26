import { config } from 'dotenv';
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';

config({ path: process.env.ENV_FILE ?? '../.env' });

const { Pool } = pg;
export interface Database {
  [table: string]: Record<string, unknown>;
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
export { sql };
