import Link from 'next/link';
import { z } from 'zod';
import { ActionForm } from '@/components/action-form';
import { AdminRefresh } from '@/components/admin-refresh';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { call, optional } from '@/lib/backend';
import { customer, invitationSummary, monitoring, order } from '@/lib/contracts';
import { requireSession } from '@/lib/session';
import { loadThemeCatalog } from '@/lib/theme-presentation';
import { assignTheme, changeAccount, createCustomer, expireInvitation, resetPassword } from './actions';

function VersionFields({ id, version }: { id: string; version: number }) {
  return <><input type="hidden" name="id" value={id} /><input type="hidden" name="expectedVersion" value={version} /></>;
}

export default async function AdminPage({ searchParams }: PageProps<'/admin'>) {
  const session = await requireSession('ADMIN');
  const { panel } = await searchParams;
  const current = panel === 'pelanggan' || panel === 'tema' || panel === 'undangan' ? panel : undefined;
  const titles = { pelanggan: 'Data Pelanggan', tema: 'Penetapan Tema', undangan: 'Pantau Undangan' };
  const [customers, pending, overview, themes] = await Promise.all([
    call('auth', '/users', z.array(customer), session),
    call('order', '/admin/orders/pending', z.array(order), session),
    call('order', '/admin/monitoring', monitoring, session),
    loadThemeCatalog(),
  ]);

  const themeNames = new Map(themes.map(theme => [theme.id, theme.name]));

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

  const liveCount = [...statuses.values()].filter((status) => status === 'LIVE').length;

  const pendingPanel = (
    <section className="panel" aria-labelledby="pending-heading">
      <h2 id="pending-heading">Menunggu publikasi</h2>
      {visiblePending.length === 0 ? <p>Tidak ada assignment menunggu.</p> : (
        <ul className="records">
          {visiblePending.map(({ id, themeId, customerId }) => (
            <li key={id}><strong>{themeNames.get(themeId) ?? themeId}</strong>
              <span>{emails.get(customerId) ?? customerId}</span><InvitationStatus status="ASSIGNED" />
              <span className="identifier">{id}</span></li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <DashboardLayout area="admin" current={current ? `/admin?panel=${current}` : '/admin'}>
      <AdminRefresh />
      <header className="mumix-dashboard-heading" data-reveal>
        <h1>{current ? titles[current] : 'Dashboard Admin'}</h1>
        {!current && <p>Ringkasan pelanggan dan undangan pernikahan.</p>}
      </header>
      {!current && (
        <>
          <div className="mumix-admin-overview" data-reveal>
            <dl className="mumix-admin-stats">
              <div><dt>Pelanggan</dt><dd>{customers.length}</dd></div>
              <div><dt>Draf</dt><dd>{visiblePending.length}</dd></div>
              <div><dt>Tayang</dt><dd>{liveCount}</dd></div>
            </dl>
          </div>
          <nav className="mumix-summary-links" aria-label="Pintasan pengelolaan" data-reveal>
            <Link href="/admin?panel=pelanggan">{active.length} pelanggan aktif →</Link>
            <Link href="/admin?panel=tema">Tetapkan tema →</Link>
            <Link href="/admin?panel=undangan">Pantau undangan →</Link>
          </nav>
        </>
      )}
      {current === 'pelanggan' && (
        <>
          <section className="panel" id="buat-pelanggan" data-reveal>
            <h2>Buat Pelanggan</h2>
            <ActionForm action={createCustomer} label="Buat Pelanggan">
              <label>Email pelanggan<input type="email" name="email" required maxLength={254} /></label>
              <label>Kata sandi awal<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
            </ActionForm>
          </section>
          <section className="panel" id="pelanggan" data-reveal>
            <h2>Pelanggan</h2>
            {customers.length === 0 ? <p>Belum ada pelanggan.</p> : (
              <table className="mumix-customer-table">
                <thead><tr><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead>
                <tbody>
                {customers.map(({ id, email, version, deletedAt }) => {
                  const active = deletedAt === null;
                  return (
                    <tr key={id}>
                      <th scope="row">{email}</th>
                      <td><span className={`mumix-status ${active ? 'mumix-status--live' : 'mumix-status--expired'}`}>
                        {active ? 'Aktif' : 'Nonaktif'}
                      </span></td>
                      <td><details>
                        <summary aria-label={`Aksi untuk ${email}`}>Aksi</summary>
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
                      </details></td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
      {current === 'tema' && (
        <div className="workspace-grid" data-reveal>
          <section className="panel" id="penetapan-tema">
            <h2>Penetapan tema</h2>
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
                  {themes.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
                </select>
              </ActionForm>
            )}
          </section>
          {pendingPanel}
        </div>
      )}
      {current === 'undangan' && (
        <div className="mumix-admin-sections" data-reveal>
          {pendingPanel}
          <section className="panel" id="pantau-undangan" aria-labelledby="monitor-heading">
            <h2 id="monitor-heading">Pantau undangan</h2>
            {statuses.size === 0 ? <p>Belum ada pesanan untuk dipantau.</p> : (
              <ul className="records">
                {[...statuses].map(([id, status]) => {
                  const item = all.get(id);
                  const detail = invitations.get(id);
                  return (
                    <li key={id}>
                      <div>{item && <strong>{themeNames.get(item.themeId) ?? item.themeId} · {emails.get(item.customerId)}</strong>}
                        <p className="identifier">{id}</p></div>
                      <InvitationStatus status={status} />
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
        </div>
      )}
    </DashboardLayout>
  );
}
