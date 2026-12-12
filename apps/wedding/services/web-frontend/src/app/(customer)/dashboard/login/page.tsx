import { redirect } from 'next/navigation';

export default async function CustomerLogin({ searchParams }: PageProps<'/dashboard/login'>) {
  const { password, email } = await searchParams;
  const query = new URLSearchParams();
  if (password === 'changed' || password === 'setup') query.set('password', password);
  if (email === 'changed' || email === 'setup') query.set('email', email);
  redirect('/login' + (query.size ? '?' + query.toString() : ''));
}
