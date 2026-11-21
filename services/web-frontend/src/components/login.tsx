import { redirect } from 'next/navigation';
import { login } from '@/lib/auth-actions';
import { readSession, type Role } from '@/lib/session';
import { ActionForm } from './action-form';
import { Navigation } from './navigation';

export async function Login({ role }: { role: Role }) {
  const session = await readSession();
  if (session?.user.role === role) redirect(role === 'ADMIN' ? '/admin' : '/dashboard');
  return (
    <>
      <Navigation />
      <main className="shell narrow">
        <section className="panel">
          <h1>{role === 'ADMIN' ? 'Masuk Admin' : 'Masuk Pelanggan'}</h1>
          <ActionForm action={login.bind(null, role)} label="Masuk">
            <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username" /></label>
            <label>Kata sandi<input name="password" type="password" required maxLength={128} autoComplete="current-password" /></label>
            <div hidden><label>Situs web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          </ActionForm>
        </section>
      </main>
    </>
  );
}
