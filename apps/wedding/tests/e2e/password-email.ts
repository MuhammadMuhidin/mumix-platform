import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { openToken } from '../../../../packages/shared-smtp/index.mjs';

function setupToken(email: string) {
  const project = process.env.E2E_COMPOSE_PROJECT;
  const key = process.env.SMTP_OUTBOX_KEY;
  if (!project || !/^wedding-e2e(-[a-z0-9]+)*$/.test(project) || !key || process.env.SMTP_HOST) {
    throw new Error('Gunakan project wedding-e2e disposable dan kunci antrean sintetis tanpa SMTP_HOST.');
  }
  const db = execFileSync('docker', [
    'exec', '-i', project + '-postgres', 'sh', '-ec',
    'PGPASSWORD="$AUTH_DB_PASSWORD" psql -XAtq -w -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$AUTH_DB_USER" -d "$AUTH_DB_NAME" -v email="$1"',
    'sh', email,
  ], { encoding: 'utf8', input: `
    SELECT json_build_object('id', t.id, 'customerId', t.account_id, 'expiresAt', t.expires_at, 'payload', o.payload)
    FROM customer_password_tokens t JOIN customer_password_outbox o ON o.id=t.id JOIN "User" u ON u.id=t.account_id
    WHERE u.email=:'email' AND t.purpose='setup' AND t.revoked_at IS NULL AND t.consumed_at IS NULL
    ORDER BY t.issued_at DESC LIMIT 1;
  ` });
  const job = JSON.parse(db);
  return openToken(job.payload, key, { product: 'wedding', purpose: 'setup', email,
    jobId: job.id, accountId: job.customerId, expiresAt: new Date(job.expiresAt) });
}

export async function setInitialPassword(page: Page, email: string, password: string) {
  const response = await page.goto('/dashboard/login/pengaturan-kata-sandi?tujuan=setup#' + setupToken(email));
  expect(response?.headers()['cache-control']).toContain('no-store');
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.getByRole('heading', { name: 'Atur kata sandi' })).toBeVisible();
  await expect(page.locator('.mumix-wedding-auth .mumix-auth-card')).toBeVisible();
  await expect(page.locator('.mumix-dashboard-bar')).toHaveCount(0);
  await expect(page.getByLabel('Kata sandi saat ini', { exact: true })).toHaveCount(0);
  await page.getByLabel('Kata sandi baru', { exact: true }).fill(password);
  await page.getByLabel('Ulangi kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Simpan kata sandi', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/login\?password=setup$/);
}
