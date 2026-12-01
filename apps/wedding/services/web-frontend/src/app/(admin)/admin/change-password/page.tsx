import Link from 'next/link';
import { DashboardLayout } from '@/components/dashboard-layout';
import { ActionForm } from '@/components/action-form';
import { changeAdminPassword } from '@/lib/auth-actions';

export default function ChangePasswordPage() {
  return <DashboardLayout area="admin"><section className="panel" style={{maxWidth:460,margin:'0 auto'}}><h1>Ganti kata sandi</h1><p>Gunakan minimal 15 karakter. Sesi lain akan berakhir setelah disimpan.</p>
    <ActionForm action={changeAdminPassword} label="Simpan kata sandi">
      <label>Kata sandi saat ini<input type="password" name="current" required maxLength={128} autoComplete="current-password"/></label>
      <label>Kata sandi baru<input type="password" name="password" required minLength={15} maxLength={128} autoComplete="new-password"/></label>
      <label>Ulangi kata sandi<input type="password" name="confirmation" required minLength={15} maxLength={128} autoComplete="new-password"/></label>
    </ActionForm><Link href="/admin">Batal</Link>
  </section></DashboardLayout>;
}
