import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import SecurePasswordField from '@/components/secure-password-field';
import { DashboardLayout } from '@/components/dashboard-layout';
import { ActionForm } from '@/components/action-form';
import { changeAdminPassword } from '@/lib/auth-actions';

export default async function ChangePasswordPage() {
  await requireSession('ADMIN');
  if (process.env.ADMIN_SSO_ENABLED === '1') redirect('https://auth.mumix.biz.id/realms/mumix-admin/account/');
  return <DashboardLayout area="admin"><div className="mumix-auth-wrap mumix-wedding-auth"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1><p>Gunakan minimal 15 karakter. Sesi lain akan berakhir setelah disimpan.</p></div>
    <ActionForm action={changeAdminPassword} label="Simpan kata sandi">
      <SecurePasswordField label="Kata sandi saat ini" name="current" maxLength={128} autoComplete="current-password"/>
      <SecurePasswordField label="Kata sandi baru" name="password" maxLength={128} minLength={15} autoComplete="new-password"/>
      <SecurePasswordField label="Ulangi kata sandi" name="confirmation" maxLength={128} minLength={15} autoComplete="new-password"/>
    </ActionForm><Link className="mumix-auth-cancel" href="/admin">Batal</Link>
  </section></div></DashboardLayout>;
}
