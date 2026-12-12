import { z } from 'zod';
import { ActionForm } from '@/components/action-form';
import { AdminRefresh } from '@/components/admin-refresh';
import { DashboardLayout, InvitationStatus } from '@/components/dashboard-layout';
import { BackendError, call, optional } from '@/lib/backend';
import { adminInvitationMonitor, customer, customerRecovery, id, monitoring, order } from '@/lib/contracts';
import { confirmSession, requireSession } from '@/lib/session';
import { loadThemeCatalog } from '@/lib/theme-presentation';
import { AdminThemeToggle } from '@/components/admin-theme-toggle';
import { catalogTrack } from '@/lib/music';
import { MusicLibrary } from './music-library';
import { saveDemoMusic } from './music-actions';
import './theme-management.css';
import './invitation-monitoring.css';
import { formatInvitationDate, invitationPeriod } from '@/lib/invitation-period';
import { assignTheme, changeAccount, changeCustomerEmail, createCustomer, expireInvitation, sendPasswordEmail, saveThemePrice, setThemeAvailability } from './actions';

function VersionFields({ id, version }: { id: string; version: number }) {
  return <><input type="hidden" name="id" value={id} /><input type="hidden" name="expectedVersion" value={version} /></>;
}

export default async function AdminPage(props: PageProps<'/admin'>) {
  const session = await requireSession('ADMIN');
  try {
    return await renderAdminPage(props, session);
  } catch (error) {
    if (error instanceof BackendError && error.status === 401) {
      await confirmSession(session.token, 'ADMIN');
    }
    throw error;
  }
}

async function renderAdminPage({ searchParams }: PageProps<'/admin'>, session: Awaited<ReturnType<typeof requireSession>>) {
  const { panel } = await searchParams;
  if (panel === 'musik') {
    return <DashboardLayout area="admin" current="/admin?panel=musik">
      <header className="mumix-dashboard-heading"><h1>Pustaka Musik</h1></header>
      <MusicLibrary session={session} />
    </DashboardLayout>;
  }
  const current = panel === 'pelanggan' || panel === 'tema' || panel === 'data-tema' || panel === 'undangan' ? panel : undefined;
  const titles = { pelanggan: 'Data Pelanggan', tema: 'Penetapan Tema', 'data-tema': 'Data Tema', undangan: 'Pantau Undangan' };
  const adminThemePrice = z.strictObject({
    themeId: z.string(), name: z.string(), code: z.string(), category: z.string(), description: z.string(),
    price: z.int().nonnegative(), originalPrice: z.int().nonnegative(), version: z.int().min(1), demoMusicId: id.nullable().optional(),
  });
  const adminThemeAvailability = z.strictObject({
    themeId: z.string(), active: z.boolean(), version: z.int().min(1),
    draftCount: z.int().nonnegative(), liveCount: z.int().nonnegative(),
  });
  const [customers, pending, overview, themes, themePrices, themeStates, tracks, recovery] = await Promise.all([
    call('auth', '/users', z.array(customer), session),
    call('order', '/admin/orders/pending', z.array(order), session),
    call('order', '/admin/monitoring', monitoring, session),
    loadThemeCatalog(),
    call('invitation', '/admin/themes', z.array(adminThemePrice), session),
    call('order', '/admin/themes', z.array(adminThemeAvailability), session),
    current === 'data-tema' ? call('invitation', '/music/catalog', z.array(catalogTrack), session) : [],
    current === 'pelanggan' ? call('auth', '/users/recovery', z.array(customerRecovery), session) : [],
  ]);
  const themeStateById = new Map(themeStates.map((item) => [item.themeId, item]));
  const recoveryById = new Map(recovery.map(item => [item.id, item]));

  const themeNames = new Map(themePrices.map(theme => [theme.themeId, theme.name]));

  // Read invitation state directly so an in-flight order synchronization cannot expose assignment actions.
  const liveCandidates = overview.activeOrders.filter((item) => item.status === 'LIVE');
  const all = new Map([...liveCandidates, ...pending].map((item) => [item.id, item]));
  const detailCandidates = current === 'undangan' ? [...all.values(), ...(overview.expiredOrders ?? [])] : [...all.values()];
  const details = await Promise.all(detailCandidates.map(async (item) => [
    item.id, await optional(call('invitation', `/admin/invitations/${item.id}`, adminInvitationMonitor, session), 'INVITATION_NOT_FOUND'),
  ] as const));
  const invitations = new Map(details);
  for (const item of overview.expiredOrders ?? []) all.set(item.id, item);
  const visiblePending = pending.filter(({ id }) => !invitations.get(id) || invitations.get(id)?.status === 'ASSIGNED');
  const active = customers.filter(({ deletedAt }) => deletedAt === null);
  const emails = new Map(customers.map(({ id, email }) => [id, email]));
  const statuses = new Map(overview.invitationStatuses.map(({ orderId, status }) => [orderId, status]));
  for (const [id, detail] of invitations) if (detail) statuses.set(id, detail.status);

  const liveCount = [...statuses.values()].filter((status) => status === 'LIVE').length;

  const now = Date.now();
  const monitored = [...statuses].filter(([, status]) => status !== 'ASSIGNED').map(([id, status]) => {
    const detail = invitations.get(id);
    return { id, status, detail, item: all.get(id), period: invitationPeriod(detail?.publishedAt ?? null, status, now) };
  }).sort((a, b) => Number(a.status === 'EXPIRED') - Number(b.status === 'EXPIRED') ||
    (a.period.days ?? Infinity) - (b.period.days ?? Infinity));
  const endedCount = monitored.filter(({ status, period }) => status === 'LIVE' && period.tone === 'ended').length;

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
      {current === 'undangan' && <AdminRefresh />}
      {current === 'pelanggan' && <AdminRefresh interval={5000} polling={recovery.some(item => item.emailChange?.status === 'pending' || (item.delivery && ['queued', 'processing', 'accepted'].includes(item.delivery.status)))} /> }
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
        </>
      )}
      {current === 'pelanggan' && (
        <>
          <section className="panel" id="buat-pelanggan" data-reveal>
            <h2>Buat Pelanggan</h2>
            <ActionForm action={createCustomer} label="Buat Pelanggan">
              <label>Email pelanggan<input type="email" name="email" required maxLength={254} /></label>
              <p>Tautan pengaturan kata sandi akan dikirim ke email pelanggan.</p>
            </ActionForm>
          </section>
          <section className="panel" id="pelanggan" data-reveal>
            <h2>Pelanggan</h2>
            {customers.length === 0 ? <p>Belum ada pelanggan.</p> : (
              <table className="mumix-customer-table">
                <thead><tr><th scope="col">Email</th><th scope="col">Status akun</th><th scope="col">Aksi</th></tr></thead>
                <tbody>
                {customers.map(({ id, email, version, deletedAt }) => {
                  const active = deletedAt === null;
                  const password = recoveryById.get(id);
                  const change = password?.emailChange;
                  return (
                    <tr key={id}>
                      <th scope="row">{email}</th>
                      <td><span className={`mumix-status ${active ? 'mumix-status--live' : 'mumix-status--expired'}`}>
                        {active ? 'Aktif' : 'Nonaktif'}
                      </span>{password && <>
                        <p aria-live="polite">Verifikasi email: {password.emailVerified ? 'Terverifikasi' : 'Belum terverifikasi'}</p>
                        {change && <p>Perubahan email: {change.label}{change.status === 'pending' && <> · {change.email} · {change.smtpLabel}</>}</p>}
                        <p aria-live="polite" className="mumix-customer-password">Kata sandi: {password.passwordLabel}</p>
                        {password.delivery && !['completed', 'expired'].includes(password.delivery.status) && <p className="mumix-customer-delivery">Pengiriman email kata sandi: {password.delivery.smtpLabel}</p>}
                      </>}</td>
                      <td><details>
                        <summary aria-label={`Aksi untuk ${email}`}>Aksi</summary>
                        <ActionForm label={active ? 'Nonaktifkan' : 'Aktifkan'}
                        confirmation={active ? 'Nonaktifkan akun dan akhiri seluruh sesi pelanggan ini?' : undefined}
                        action={changeAccount.bind(null, active ? 'deactivate' : 'activate')}>
                        <VersionFields id={id} version={version} />
                      </ActionForm>
                      {active && change?.status !== 'pending' && <ActionForm action={changeCustomerEmail} label="Ubah email pelanggan"
                        confirmation="Kirim konfirmasi ke email baru? Email saat ini tetap berlaku hingga pelanggan mengonfirmasi.">
                        <VersionFields id={id} version={version} />
                        <label>Email baru<input name="email" type="email" maxLength={254} autoComplete="email" required /></label>
                      </ActionForm>}
                      {active && change && (change.status === 'pending' || change.status === 'expired') && <ActionForm action={changeCustomerEmail} label="Kirim ulang konfirmasi email"
                        confirmation={`Kirim konfirmasi baru ke ${change.email}? Tautan sebelumnya akan dibatalkan.`}>
                        <VersionFields id={id} version={version} /><input type="hidden" name="operation" value="resend" />
                      </ActionForm>}
                      {active && change?.status === 'pending' && <ActionForm action={changeCustomerEmail} label="Batalkan perubahan email"
                        confirmation="Batalkan permintaan perubahan email?">
                        <VersionFields id={id} version={version} /><input type="hidden" name="operation" value="cancel" />
                      </ActionForm>}
                      {active && password && <>
                        {password.setupPending ? (
                          <ActionForm action={sendPasswordEmail.bind(null, 'resend-setup')} label="Kirim ulang email pengaturan kata sandi"
                            confirmation={`Kirim tautan pengaturan baru ke ${email}? Tautan sebelumnya akan dibatalkan.`}>
                            <VersionFields id={id} version={version} />
                          </ActionForm>
                        ) : (
                          <ActionForm action={sendPasswordEmail.bind(null, 'reset')} label="Reset kata sandi"
                            confirmation={`Kirim tautan reset ke ${email}? Sesi pelanggan berakhir setelah kata sandi baru disimpan.`}>
                            <VersionFields id={id} version={version} />
                          </ActionForm>
                        )}
                        {!password.setupPending && password.delivery?.purpose === 'reset' && password.delivery.status !== 'completed' && (
                          <ActionForm action={sendPasswordEmail.bind(null, 'resend-reset')} label="Kirim ulang email reset kata sandi"
                            confirmation={`Kirim tautan reset baru ke ${email}? Tautan sebelumnya akan dibatalkan.`}>
                            <VersionFields id={id} version={version} />
                          </ActionForm>
                        )}
                      </>}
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
      {current === 'data-tema' && (
        <section className="panel mumix-theme-management" data-reveal aria-labelledby="manage-themes-title">
          <h2 id="manage-themes-title">Data Tema</h2>
          <p>Harga tampil dan harga coret di koleksi berasal dari database. Harga coret wajib lebih besar daripada harga tampil.</p>
          <p>Penonaktifan hanya diizinkan jika tema tidak memiliki pesanan Draf maupun LIVE. Undangan yang sudah LIVE tetap berjalan.</p>
          <div className="mumix-theme-management-list">
            {themePrices.length === 0 && <p>Belum ada tema.</p>}
            {themePrices.map((theme) => {
              const state = themeStateById.get(theme.themeId);
              if (!state) return <p key={theme.themeId} role="alert">Status tema {theme.name} tidak tersedia. Periksa konfigurasi backend.</p>;
              return <details key={theme.themeId} name="admin-theme-management" className="mumix-theme-management-card">
                <summary className="mumix-theme-management-heading">
                  <span className="mumix-theme-management-identity">
                    <strong>{theme.name}</strong>
                    <span className="mumix-theme-management-meta">{theme.code} · {theme.category}</span>
                  </span>
                  <span className={`mumix-status ${state.active ? 'mumix-status--live' : 'mumix-status--expired'}`}>
                    {state.active ? 'Aktif' : 'Nonaktif'}
                  </span>
                  <span className="mumix-theme-management-chevron" aria-hidden="true" />
                </summary>
                <div className="mumix-theme-management-controls">
                  <div>
                    <h3>Harga katalog</h3>
                    <ActionForm action={saveThemePrice} label="Simpan Harga">
                      <input type="hidden" name="themeId" value={theme.themeId} />
                      <input type="hidden" name="expectedVersion" value={theme.version} />
                      <label>Harga tampil (Rp)
                        <input type="number" inputMode="numeric" name="price" defaultValue={theme.price}
                          min={0} max={2000000000} step={1} required />
                      </label>
                      <label>Harga coret (Rp)
                        <input type="number" inputMode="numeric" name="originalPrice" defaultValue={theme.originalPrice}
                          min={1} max={2000000000} step={1} required />
                      </label>
                    </ActionForm>
                  </div>
                  <div>
                    <h3>Musik DEMO</h3>
                    <ActionForm action={saveDemoMusic.bind(null, theme.themeId)} label="Simpan Musik DEMO">
                      <input type="hidden" name="expectedVersion" value={theme.version} />
                      <label>Trek
                        <select className="field-control" name="musicId" key={theme.version} defaultValue={theme.demoMusicId ?? ''}>
                          <option value="">Tanpa musik</option>
                          {theme.demoMusicId && !tracks.some(({ id }) => id === theme.demoMusicId) &&
                            <option value={theme.demoMusicId} disabled>Trek tidak tersedia</option>}
                          {tracks.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                        </select>
                      </label>
                    </ActionForm>
                  </div>
                  <div>
                    <h3>Ketersediaan tema</h3>
                    <p>Draf: {state.draftCount} · LIVE: {state.liveCount}</p>
                    <AdminThemeToggle
                      themeId={theme.themeId} name={theme.name}
                      active={state.active} version={state.version}
                      draftCount={state.draftCount} liveCount={state.liveCount}
                      action={setThemeAvailability} />
                  </div>
                </div>
              </details>;
            })}
          </div>
        </section>
      )}
      {current === 'undangan' && (
        <div className="mumix-invitation-monitor" data-reveal>
          <div className="mumix-monitor-overview" aria-label="Ringkasan pemantauan">
            <div><span>Menunggu publikasi</span><strong>{visiblePending.length}</strong></div>
            <div><span>Sedang tayang</span><strong>{liveCount}</strong></div>
            <div><span>Perlu Manual Expire</span><strong>{endedCount}</strong></div>
            <div><span>Kedaluwarsa</span><strong>{monitored.filter(({ status }) => status === 'EXPIRED').length}</strong></div>
          </div>
          <section className="panel mumix-monitor-panel" id="pantau-undangan" aria-labelledby="monitor-heading">
            <div className="mumix-monitor-heading">
              <h2 id="monitor-heading">Pantau undangan</h2>
              <p>Masa aktif satu bulan sejak publikasi (WIB). Masa berakhir tidak menonaktifkan undangan secara otomatis.</p>
            </div>
            {monitored.length === 0 ? <p>Belum ada undangan yang diterbitkan.</p> : (
              <ul className="mumix-monitor-list">
                {monitored.map(({ id, status, item, detail, period }) => (
                  <li key={id} className="mumix-monitor-card">
                    <div className="mumix-monitor-card-top">
                      <div className="mumix-monitor-identity">
                        <strong>{item ? themeNames.get(item.themeId) ?? item.themeId : 'Undangan'}</strong>
                        {item && <span>{emails.get(item.customerId) ?? item.customerId}</span>}
                        {detail && <span className="mumix-monitor-slug">/{detail.slug}</span>}
                      </div>
                      <div className="mumix-monitor-badges">
                        <InvitationStatus status={status} />
                        <span className={`mumix-monitor-period mumix-monitor-period--${period.tone}`}>{period.label}</span>
                      </div>
                    </div>
                    <dl className="mumix-monitor-dates">
                      <div><dt>Tanggal &amp; jam LIVE</dt><dd>{detail?.publishedAt ? <time dateTime={detail.publishedAt}>{formatInvitationDate(detail.publishedAt)}</time> : 'Belum tersedia'}</dd></div>
                      <div><dt>Akhir masa aktif</dt><dd>{period.end ? <time dateTime={period.end}>{formatInvitationDate(period.end)}</time> : 'Belum tersedia'}</dd></div>
                      {detail?.expiredAt && <div><dt>Berakhir</dt><dd><time dateTime={detail.expiredAt}>{formatInvitationDate(detail.expiredAt)}</time></dd></div>}
                    </dl>
                    <div className="mumix-monitor-card-bottom">
                      <span className="identifier">{id}</span>
                      {detail?.status === 'LIVE' && <div className="mumix-monitor-actions">
                        <a href={`/${detail.slug}`}>Lihat Undangan</a>
                        <ActionForm action={expireInvitation} label="Manual Expire"
                          confirmation="Kedaluwarsakan undangan ini secara permanen?">
                          <VersionFields id={id} version={detail.version} />
                        </ActionForm>
                      </div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {pendingPanel}
        </div>
      )}
    </DashboardLayout>
  );
}
