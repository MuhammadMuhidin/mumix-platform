import Image from 'next/image';
import { redirect } from 'next/navigation';
import { login } from '@/lib/auth-actions';
import { readSession, type Role } from '@/lib/session';
import { storeContact } from '@/lib/store-contact';
import { ActionForm } from './action-form';
import { Navigation } from './navigation';
import { PasswordField } from './password-field';
import { ScrollReveal } from './scroll-reveal';

export async function Login({ role }: { role: Role }) {
  const session = await readSession();
  const isAdmin = role === 'ADMIN';
  if (session?.user.role === role) redirect(isAdmin ? '/admin' : '/dashboard');

  const contact = storeContact();
  const form = (
    <ActionForm action={login.bind(null, role)} label="Masuk">
      <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username"
        placeholder={isAdmin ? undefined : 'Masukkan email kamu'} /></label>
      {isAdmin
        ? <label>Kata sandi<input name="password" type="password" required maxLength={128} autoComplete="current-password" /></label>
        : <PasswordField />}
      <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {!isAdmin && contact && (
        <a className="mumix-login-help" href={`${contact}?text=${encodeURIComponent('Halo, saya perlu bantuan masuk ke akun Mumix Store.')}`}
          target="_blank" rel="noopener noreferrer">Lupa kata sandi?</a>
      )}
    </ActionForm>
  );

  if (isAdmin) {
    return (
      <>
        <Navigation />
        <ScrollReveal className="shell narrow mumix-page mumix-admin-login">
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
      <ScrollReveal className="mumix-page mumix-login">
        <div className="mumix-login-photo" aria-hidden="true">
          <Image src="/storefront/wedding-flowers.webp" alt="" width={887} height={887} sizes="(max-width: 44rem) 100vw, 42vw" />
        </div>
        <section className="mumix-login-content">
          <div>
            <span className="mumix-section-eyebrow">Selamat datang kembali</span>
            <h1>Masuk ke Mumix Store</h1>
            <p>Lihat dan kelola pesanan undanganmu.</p>
            {form}
            <p className="mumix-login-note">Akun pelanggan disiapkan oleh admin setelah pesanan dikonfirmasi.</p>
          </div>
        </section>
      </ScrollReveal>
    </>
  );
}
