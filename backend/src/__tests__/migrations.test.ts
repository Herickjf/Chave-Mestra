import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { migrate } from '../db/migrate.js';

it('scripts de inicialização e migrações convergem para as mesmas constraints', async () => {
  const config = loadConfig();
  const admin = new pg.Pool({ connectionString: config.DATABASE_URL });
  const names = ['legacy', 'bootstrap'].map(
    (prefix) => `${prefix}_${randomUUID().replaceAll('-', '')}`,
  );
  const pools: pg.Pool[] = [];
  try {
    await admin.query('CREATE EXTENSION IF NOT EXISTS citext');
    for (const name of names) {
      await admin.query(`CREATE SCHEMA "${name}"`);
      pools.push(
        new pg.Pool({
          connectionString: config.DATABASE_URL,
          options: `-c search_path=${name},public`,
        }),
      );
    }
    await migrate(pools[0]);
    for (const file of ['01_users.sql', '02_sessions.sql', '03_vault_items.sql']) {
      await pools[1].query(
        await readFile(new URL(`../../../database/scripts/${file}`, import.meta.url), 'utf8'),
      );
    }
    await migrate(pools[1]);
    await migrate(pools[0]);
    const constraints = async (pool: pg.Pool) =>
      (
        await pool.query(`
      SELECT c.relname, pg_get_constraintdef(p.oid) AS definition FROM pg_constraint p
      JOIN pg_class c ON c.oid = p.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relname IN ('users', 'sessions', 'vault_items')
      ORDER BY c.relname, definition`)
      ).rows;
    expect(await constraints(pools[0])).toEqual(await constraints(pools[1]));
  } finally {
    for (const pool of pools) await pool.end();
    for (const name of names) await admin.query(`DROP SCHEMA IF EXISTS "${name}" CASCADE`);
    await admin.end();
  }
}, 30_000);
