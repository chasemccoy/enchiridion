/* eslint-disable no-console */
import Database from 'better-sqlite3';
import { DATABASE_PATH } from '../shared/lib/data-dir';

function checkDatabaseIntegrity(): boolean {
  try {
    const db = new Database(DATABASE_PATH);

    if (!db.open) {
      console.error('❌ Database file is not accessible');
      return false;
    }

    const result = db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };

    if (result.integrity_check === 'ok') {
      console.log('✅ Database integrity check passed');
      return true;
    } else {
      console.error('⚠️ Warning: Database integrity check failed');
      console.error(`Integrity check result: ${result.integrity_check}`);
      return false;
    }
  } catch (error) {
    console.error('❌ Error checking database integrity:', error);
    return false;
  }
}

const success = checkDatabaseIntegrity();
process.exit(success ? 0 : 1);
