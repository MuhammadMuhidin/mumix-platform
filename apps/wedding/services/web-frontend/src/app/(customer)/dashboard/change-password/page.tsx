import Link from 'next/link';
import SecurePasswordField from '@/components/secure-password-field';
import { ActionForm } from '@/components/action-form';
import { DashboardLayout } from '@/components/dashboard-layout';
import { changeCustomerPassword, logout } from '@/lib/auth-actions';
import { requireSession } from '@/lib/session';

export default async function ChangePasswordPage() {
  const session = await requireSession('CUSTOMER', true);
  const required = session.user.mustChangePassword;
  const card = <div className="mumix-auth-wrap mumix-wedding-auth"><section className="mumix-auth-card"><div className="mumix-auth-heading"><h1>Ganti kata sandi</h1>
    <p>{required?'Buat kata sandi baru untuk melanjutkan.':'Sesi lain akan berakhir setelah disimpan.'} Gunakan minimal 15 karakter.</p></div>
    <ActionForm action={changeCustomerPassword} label="Simpan kata sandi">
      {!required && <SecurePasswordField label="Kata sandi saat ini" name="current" maxLength={128} autoComplete="current-password"/>}
      <SecurePasswordField label="Kata sandi baru" name="password" maxLength={128} minLength={15} autoComplete="new-password"/>
      <SecurePasswordField label="Ulangi kata sandi" name="confirmation" maxLength={128} minLength={15} autoComplete="new-password"/>
    </ActionForm>{required?<form action={logout.bind(null, 'CUSTOMER')}><button type="submit">Keluar</button></form>:<Link className="mumix-auth-cancel" href="/dashboard">Batal</Link>}
  </section></div>;
  return required ? card : <DashboardLayout area="customer">{card}</DashboardLayout>;
}
