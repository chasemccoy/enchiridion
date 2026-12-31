import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

// Where the database and uploads are. voyager keeps every app's data in ~/Data, apart from the
// code; elsewhere it stays in the repo. Both are absolute, never relative to the process CWD: the
// `ench` CLI can be run from anywhere, and a relative path would create an empty database in
// whatever directory the user ran it from.
const repoRoot = resolve(import.meta.dirname, '../..');
const voyagerData = join(homedir(), 'Data', 'enchiridion');

export const DATA_DIR =
  process.env.ENCHIRIDION_DATA || (existsSync(voyagerData) ? voyagerData : repoRoot);

/** The SQLite file. Override with DATABASE_PATH to point at a different one (tests, copies). */
export const DATABASE_PATH = process.env.DATABASE_PATH || join(DATA_DIR, 'enchiridion.db');

export const UPLOADS_DIR = join(DATA_DIR, 'uploads');
