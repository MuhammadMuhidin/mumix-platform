import Link from 'next/link';
import { redirect } from 'next/navigation';
import { login } from '@/lib/auth-actions';
import { readSession, type Role } from '@/lib/session';
import { ActionForm } from './action-form';
import SecurePasswordField from './secure-password-field';
import { Navigation } from './navigation';
import './password-recovery.css';

export async function Login({ role, passwordChanged, emailChanged, emailSetup, setupComplete }: { role: Role; passwordChanged?: boolean; emailChanged?: boolean; emailSetup?: boolean; setupComplete?: boolean }) {
  // Legacy area is a session lookup hint only, never a credential or role selector.
  const session = await readSession(role);
  if (session && !passwordChanged && !emailChanged && !emailSetup && !setupComplete) redirect(session.user.role === 'ADMIN' ? '/admin' : '/dashboard');
  return <>
    <Navigation current="login" />
    <main className="mumix-auth-wrap mumix-wedding-auth mumix-unified-login"><section className="mumix-auth-card">
      <div className="mumix-auth-heading"><span className="mumix-auth-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><p className="mumix-auth-eyebrow">MUMIX WEDDING</p><h1>Masuk ke akun</h1><p className="mumix-auth-description">Kelola undangan pernikahan Anda.</p></div>
      {setupComplete && <p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}
      {emailSetup && <p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}
      {emailChanged && <p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}
      {passwordChanged && <p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}
      <ActionForm action={login} label="Masuk">
        <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username"/></label>
        <SecurePasswordField label="Kata sandi" name="password" maxLength={128} autoComplete="current-password"/>
        <Link className="mumix-auth-forgot" href="/dashboard/login/lupa-kata-sandi">Lupa kata sandi?</Link>
        <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
      </ActionForm>
    </section></main>
  </>;
}
