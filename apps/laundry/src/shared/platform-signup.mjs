// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
import { randomUUID } from 'node:crypto';
import { createSignup, slugCandidate } from './password-email/signup.mjs';
import { digest, opaqueToken, SESSION_SECONDS } from './platform-security.mjs';
import { HttpError } from './platform-tenant-db.mjs';

const RESERVED_SLUGS = new Set([
  'admin','api','login','logout','dashboard','owner','cashier','kos','laundry','absen','orders',
  'health','healthz','assets','static','robots','sitemap','favicon','settings','receipt','receipts',
  't','www','auth','register','public','member','support','help','status',
]);

function signupError(result) {
  if (result?.message === 'SIGNUP_ACCOUNT_UNAVAILABLE' ||
      (result?.code === '23505' && result?.constraint === 'accounts_username_key')) return { status: 'invalid_code' };
  if (result?.message === 'INVALID_OUTBOX_KEY') return { status: 'unavailable' };
  throw result;
}

// Each adapter supplies its own isolated control transaction and SMTP transport.
export function createOperationalSignup({ product, transaction, principal, hashPassword, createTransport }) {
  const query = async (client, sql, values) => (await client.query(sql, values)).rows;
  const signup = createSignup({
    product,
    origin: () => process.env.APP_ORIGIN,
    transaction,
    query,
    hashPassword,
    createTransport,
    requireName: true,
    async emailTaken(client, email) {
      return Boolean((await client.query('SELECT 1 FROM accounts WHERE username=$1', [email])).rowCount);
    },
    async createTrial(client, { email, passwordHash, name, days }) {
      const tenantId = randomUUID();
      const accountId = randomUUID();
      let outlet;
      for (let attempt = 0; attempt < 10 && !outlet; attempt++) {
        let slug = slugCandidate(name, attempt);
        if (RESERVED_SLUGS.has(slug) || slug.length < 3) slug = slugCandidate(name, attempt + 10);
        const result = await client.query(`INSERT INTO outlets(id,name,slug,subscription_end)
          VALUES($1,$2,$3,clock_timestamp()+($4::integer*interval '1 day'))
          ON CONFLICT(slug) DO NOTHING
          RETURNING (subscription_end-($4::integer*interval '1 day'))::text AS started_at,
            subscription_end::text AS ends_at`, [tenantId, name, slug, days]);
        outlet = result.rows[0];
      }
      if (!outlet) throw new Error('SIGNUP_SLUG_UNAVAILABLE');
      try {
        await client.query(`INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,
          password_setup_pending,email_verified_at,password_updated_at)
          VALUES($1,$2,$3,$4,'OWNER',false,false,clock_timestamp(),clock_timestamp())`, [accountId, tenantId, email, passwordHash]);
      } catch (error) {
        if (error?.code === '23505' && error?.constraint === 'accounts_username_key') throw new Error('SIGNUP_ACCOUNT_UNAVAILABLE');
        throw error;
      }
      await client.query("INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,'CUSTOMER_TRIAL_CREATED',$2)", [accountId, tenantId]);
      const session = opaqueToken('hex');
      await client.query(`INSERT INTO sessions(token_hash,account_id,expires_at)
        VALUES($1,$2,clock_timestamp()+($3::integer*interval '1 second'))`, [digest(session), accountId, SESSION_SECONDS]);
      await client.query('SELECT schedule_subscription_notifications($1::uuid,$2::timestamptz)', [tenantId, outlet.ends_at]);
      return { tenantId, session, startedAt: outlet.started_at, endsAt: outlet.ends_at };
    },
  });
  return {
    ...signup,
    async trialStatus(token) {
      return transaction(async client => {
        const actor = await principal(client, token);
        if (!actor || actor.role !== 'OWNER' || !actor.tenant_id || actor.must_change_password) {
          throw new HttpError(403, 'Akses ditolak.');
        }
        const { rows: [trial] } = await client.query(`SELECT t.ends_at,
          (t.started_at<=clock_timestamp() AND t.ends_at>clock_timestamp() AND o.subscription_end>=t.ends_at) AS active,
          (o.subscription_end>t.ends_at) AS paid_scheduled
          FROM signup_trials t JOIN outlets o ON o.id=t.tenant_id WHERE t.tenant_id=$1`, [actor.tenant_id]);
        return trial ?? null;
      });
    },
    async complete(input, ip) {
      try {
        return await signup.complete(input, ip);
      } catch (error) {
        return signupError(error);
      }
    },
  };
}
