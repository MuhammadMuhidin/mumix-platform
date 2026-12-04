import Image from 'next/image';
import { redirect } from 'next/navigation';
import { login,verifyTotp,cancelTotp } from '@/lib/auth-actions';
import { readSession, resolveDestination,readTotpChallenge } from '@/lib/session';
import { ActionForm } from './action-form';
import SecurePasswordField from './secure-password-field';
import { Navigation } from './navigation';
import { ScrollReveal } from './scroll-reveal';
import { StorefrontOrnaments } from './storefront-ornaments';
import { storefrontFontClasses } from '@/lib/storefront-fonts';

export async function Login() {
  const session = await readSession();
  if (session) redirect(resolveDestination(session.user));

  const challenge=await readTotpChallenge();
  const form = challenge ? <><ActionForm action={verifyTotp} label="Verifikasi"><label>Kode autentikator atau pemulihan<input name="code" autoComplete="one-time-code" required maxLength={32}/></label><p>Gunakan kode enam digit atau satu kode pemulihan.</p></ActionForm><form action={cancelTotp}><button type="submit">Kembali ke login</button></form></> : (
    <ActionForm action={login} label="Masuk">
      <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username"
        placeholder="Masukkan email" /></label>
      <SecurePasswordField label="Kata sandi" name="password" maxLength={128} autoComplete="current-password" placeholder="Masukkan kata sandi"/>
      <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    </ActionForm>
  );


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
            <p>Kelola akun dan layanan Mumix Wedding.</p>
            {form}
            <p className="mumix-login-note">Akun pelanggan disiapkan oleh admin setelah pesanan dikonfirmasi.</p>
          </div>
        </section>
      </ScrollReveal>
    </>
  );
}
