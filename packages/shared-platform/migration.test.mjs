import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {migrationBody} from './migration.mjs';

test('signup migrations retain their checksums while the runner owns the transaction', async () => {
  for (const path of [
    '../../apps/booking/db/migrations/0022_signup_seen.sql',
    '../../apps/kos/db/migrations/0016_signup_seen.sql',
    '../../apps/laundry/db/migrations/0014_signup_seen.sql',
    '../../apps/absen/db/migrations/0013_signup_seen.sql',
  ]) {
    const sql = await readFile(new URL(path, import.meta.url), 'utf8');
    const name = path.split('/').at(-1);
    const sha = createHash('sha256').update(sql).digest('hex');
    const body = migrationBody(name, sql, sha);
    assert.doesNotMatch(body, /^BEGIN;$|^COMMIT;$/m);
    assert.match(body, /CREATE TABLE signup_seen_emails/);
    assert.throws(() => migrationBody(name, sql, '0'.repeat(64)), /Unexpected signup migration/);
  }
  assert.equal(migrationBody('other.sql', 'SELECT 1;', ''), 'SELECT 1;');
});
