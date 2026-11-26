import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const migration = fileURLToPath(new URL('../migrations/001_phase1.sql', import.meta.url));
try {
  await pool.query(await readFile(migration, 'utf8'));
  console.log('Applied 001_phase1.sql');
} finally {
  await pool.end();
}
