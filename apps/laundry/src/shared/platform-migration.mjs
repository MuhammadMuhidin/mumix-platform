// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
const WRAPPED_SIGNUP_MIGRATIONS = new Map([
  ['0022_signup_seen.sql', 'ed84b93d66014554e073fc27460e55b0b4f3ecfa9b85f132c919501bc981a4d1'],
  ['0016_signup_seen.sql', 'ff1d75f37f42812b326af71a36ee0de85a1e99810659941b008c85707b4697fc'],
  ['0014_signup_seen.sql', '6d24b1196df3ebef82a8b1532388e610a5a4d5acd818fd3695f5925c72952306'],
  ['0013_signup_seen.sql', '2091bfc63af1d530bf2b224d4690e6ae5fcb94e511213f20e171004c27851cf4'],
]);

// These previously applied files include their own transaction; the runner owns it.
export function migrationBody(name, sql, sha) {
  const expected = WRAPPED_SIGNUP_MIGRATIONS.get(name);
  if (!expected) return sql;
  if (sha !== expected || !sql.includes('\nBEGIN;\n') || !sql.endsWith('\nCOMMIT;\n')) {
    throw new Error('Unexpected signup migration: ' + name);
  }
  return sql.replace('\nBEGIN;\n', '\n').slice(0, -'\nCOMMIT;\n'.length);
}
