import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { login } from '@/lib/auth-actions';
import { readSession, type Role } from '@/lib/session';
import { ActionForm } from './action-form';
import SecurePasswordField from './secure-password-field';
import { Navigation } from './navigation';
import { ScrollReveal } from './scroll-reveal';
import { StorefrontOrnaments } from './storefront-ornaments';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import './password-recovery.css';

export async function Login({ role, passwordChanged, emailChanged, emailSetup, setupComplete }: { role: Role; passwordChanged?: boolean; emailChanged?: boolean; emailSetup?: boolean; setupComplete?: boolean }) {
  const session = await readSession(role);
  const isAdmin = role === 'ADMIN';
  if (session?.user.role === role && !passwordChanged && !emailChanged && !emailSetup && !setupComplete) redirect(isAdmin ? '/admin' : '/dashboard');

  const form = (
    <ActionForm action={login.bind(null, role)} label="Masuk">
      <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username"
        placeholder="Masukkan email" /></label>
      <SecurePasswordField label="Kata sandi" name="password" maxLength={128} autoComplete="current-password" placeholder="Masukkan kata sandi"/>
      {!isAdmin && <Link className="mumix-auth-forgot" href="/dashboard/login/lupa-kata-sandi">Lupa kata sandi?</Link>}
      <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    </ActionForm>
  );

  if (isAdmin) {
    return (
      <>
        <Navigation />
        <ScrollReveal className={`shell narrow mumix-page mumix-admin-login ${storefrontFontClasses}`}>
          <StorefrontOrnaments scene="admin" />
          <section className="panel mumix-admin-login-panel" data-reveal>
            <span className="mumix-section-eyebrow">Area pengelolaan</span>
            <h1>Masuk Admin</h1>
            <p>Kelola pelanggan dan pantau undangan dari satu tempat.</p>
            {form}
          </section>
        </ScrollReveal>
      </>
    );
  }

  return (
    <>
      <Navigation current="login" />
      <ScrollReveal className={`mumix-page mumix-login ${storefrontFontClasses}`}>
        <div className="mumix-login-photo" aria-hidden="true">
          <Image src="/storefront/wedding-flowers.webp" alt="" width={887} height={887} sizes="(max-width: 44rem) 100vw, 42vw" />
        </div>
        <section className="mumix-login-content">
          <StorefrontOrnaments scene="customer" />
          <div>
            <span className="mumix-section-eyebrow">Selamat datang kembali</span>
            <h1>Masuk ke Mumix Wedding</h1>
            <p>Lihat dan kelola pesanan undanganmu.</p>
            {setupComplete && <p role="status">Kata sandi berhasil diatur. Silakan masuk.</p>}
            {emailSetup && <p role="status">Email berhasil dikonfirmasi. Periksa email baru untuk mengatur kata sandi pertama.</p>}
            {emailChanged && <p role="status">Email berhasil dikonfirmasi. Silakan masuk menggunakan email baru dan kata sandi sebelumnya.</p>}
            {passwordChanged && <p role="status">Kata sandi berhasil diperbarui. Silakan masuk kembali.</p>}
            {form}
            <p className="mumix-login-note">Akun pelanggan disiapkan oleh admin setelah pesanan dikonfirmasi.</p>
          </div>
        </section>
      </ScrollReveal>
    </>
  );
}
