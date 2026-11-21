import { z } from 'zod';
import { ActionForm } from '@/components/action-form';
import { AdminRefresh } from '@/components/admin-refresh';
import { Navigation } from '@/components/navigation';
import { call, optional } from '@/lib/backend';
import { customer, invitationSummary, monitoring, order } from '@/lib/contracts';
import { requireSession } from '@/lib/session';
import { getTheme, themeCatalog } from '@/themes';
import { assignTheme, changeAccount, createCustomer, expireInvitation, resetPassword } from './actions';

function VersionFields({ id, version }: { id: string; version: number }) {
  return <><input type="hidden" name="id" value={id} /><input type="hidden" name="expectedVersion" value={version} /></>;
}

export default async function AdminPage() {
  const session = await requireSession('ADMIN');
  const [customers, pending, overview] = await Promise.all([
    call('auth', '/users', z.array(customer), session),
    call('order', '/admin/orders/pending', z.array(order), session),
    call('order', '/admin/monitoring', monitoring, session),
  ]);

  // Read invitation state directly so an in-flight order synchronization cannot expose assignment actions.
  const liveCandidates = overview.activeOrders.filter((item) => item.status === 'LIVE');
  const all = new Map([...liveCandidates, ...pending].map((item) => [item.id, item]));
  const details = await Promise.all([...all.values()].map(async (item) => [
    item.id, await optional(call('invitation', `/admin/invitations/${item.id}`, invitationSummary, session), 'INVITATION_NOT_FOUND'),
  ] as const));
  const invitations = new Map(details);
  for (const item of overview.expiredOrders ?? []) all.set(item.id, item);
  const visiblePending = pending.filter(({ id }) => !invitations.get(id) || invitations.get(id)?.status === 'ASSIGNED');
  const active = customers.filter(({ deletedAt }) => deletedAt === null);
  const emails = new Map(customers.map(({ id, email }) => [id, email]));
  const statuses = new Map(overview.invitationStatuses.map(({ orderId, status }) => [orderId, status]));
  for (const [id, detail] of invitations) if (detail) statuses.set(id, detail.status);

  return (
    <>
      <Navigation area="admin" />
      <AdminRefresh />
      <main className="shell">
        <h1>Admin</h1>
        <div className="workspace-grid">
          <section className="panel">
            <h2>Buat Pelanggan</h2>
            <ActionForm action={createCustomer} label="Buat Pelanggan">
              <label>Email pelanggan<input type="email" name="email" required maxLength={254} /></label>
              <label>Kata sandi awal<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
            </ActionForm>
          </section>
          <section className="panel">
            <h2>Assignment Tema</h2>
            {active.length === 0 ? <p>Buat atau aktifkan pelanggan untuk menetapkan tema.</p> : (
              <ActionForm action={assignTheme} label="Tetapkan Tema">
                <label className="field-label" htmlFor="assignment-customer">Pelanggan</label>
                <select className="field-control" id="assignment-customer" name="customerId" required defaultValue="">
                  <option value="" disabled>Pilih pelanggan</option>
                  {active.map(({ id, email }) => <option value={id} key={id}>{email}</option>)}
                </select>
                <label className="field-label" htmlFor="assignment-theme">Tema</label>
                <select className="field-control" id="assignment-theme" name="themeId" required defaultValue="">
                  <option value="" disabled>Pilih tema</option>
                  {themeCatalog.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
                </select>
              </ActionForm>
            )}
          </section>
        </div>
        <section className="panel">
          <h2>Pelanggan</h2>
          {customers.length === 0 ? <p>Belum ada pelanggan.</p> : (
            <ul className="records">
              {customers.map(({ id, email, version, deletedAt }) => {
                const active = deletedAt === null;
                return (
                  <li key={id} className="customer-record">
                    <div><strong>{email}</strong><p>{active ? 'Aktif' : 'Nonaktif'}</p></div>
                    <ActionForm label={active ? 'Nonaktifkan' : 'Aktifkan'}
                      confirmation={active ? 'Nonaktifkan akun dan akhiri seluruh sesi pelanggan ini?' : undefined}
                      action={changeAccount.bind(null, active ? 'deactivate' : 'activate')}>
                      <VersionFields id={id} version={version} />
                    </ActionForm>
                    {active && <details><summary>Reset Kata Sandi</summary>
                      <ActionForm action={resetPassword} label="Simpan Kata Sandi"
                        confirmation="Ganti kata sandi dan akhiri sesi pelanggan saat ini?">
                        <VersionFields id={id} version={version} />
                        <label>Kata sandi baru<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
                      </ActionForm>
                    </details>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="pending-heading">
          <h2 id="pending-heading">Assignment Menunggu</h2>
          {visiblePending.length === 0 ? <p>Tidak ada assignment menunggu.</p> : (
            <ul className="records">
              {visiblePending.map(({ id, themeId, customerId }) => (
                <li key={id}><strong>{getTheme(themeId)?.name ?? themeId}</strong>
                  <span>{emails.get(customerId) ?? customerId}</span><span className="status">ASSIGNED</span>
                  <span className="identifier">{id}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="monitor-heading">
          <h2 id="monitor-heading">Monitoring Undangan</h2>
          {statuses.size === 0 ? <p>Belum ada pesanan untuk dipantau.</p> : (
            <ul className="records">
              {[...statuses].map(([id, status]) => {
                const item = all.get(id);
                const detail = invitations.get(id);
                return (
                  <li key={id}>
                    <div>{item && <strong>{getTheme(item.themeId)?.name ?? item.themeId} · {emails.get(item.customerId)}</strong>}
                      <p className="identifier">{id}</p></div>
                    <span className="status">{status}</span>
                    {detail?.status === 'LIVE' && <>
                      <a href={`/${detail.slug}`}>Lihat Undangan</a>
                      <ActionForm action={expireInvitation} label="Manual Expire"
                        confirmation="Kedaluwarsakan undangan ini secara permanen?">
                        <VersionFields id={id} version={detail.version} />
                      </ActionForm>
                    </>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
