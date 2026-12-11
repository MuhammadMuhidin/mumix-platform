import { Login } from '@/components/login';

export default async function CustomerLogin({ searchParams }: PageProps<'/dashboard/login'>) {
  const { password, email } = await searchParams;
  return <Login role="CUSTOMER" passwordChanged={password === 'changed'} setupComplete={password === 'setup'} emailChanged={email === 'changed'} emailSetup={email === 'setup'} />;
}
