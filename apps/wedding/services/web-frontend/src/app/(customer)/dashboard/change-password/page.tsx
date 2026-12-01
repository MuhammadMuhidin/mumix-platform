import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { changeCustomerPassword, logout } from '@/lib/auth-actions';
import { requireSession } from '@/lib/session';

export default async function ChangePasswordPage() {
  const session = await requireSession('CUSTOMER', true);
  const required = session.user.mustChangePassword;
  return <div className="mumix-auth-wrap"><section className="mumix-auth-card"><h1>Ganti kata sandi</h1>
    <p>{required?'Buat kata sandi baru untuk melanjutkan.':'Sesi lain akan berakhir setelah disimpan.'} Gunakan minimal 15 karakter.</p>
    <ActionForm action={changeCustomerPassword} label="Simpan kata sandi">
      {!required && <label>Kata sandi saat ini<input type="password" name="current" required maxLength={128} autoComplete="current-password"/></label>}
      <label>Kata sandi baru<input type="password" name="password" required minLength={15} maxLength={128} autoComplete="new-password"/></label>
      <label>Ulangi kata sandi<input type="password" name="confirmation" required minLength={15} maxLength={128} autoComplete="new-password"/></label>
    </ActionForm>{required?<form action={logout}><button type="submit">Keluar</button></form>:<Link href="/dashboard">Batal</Link>}
  </section></div>;
}
