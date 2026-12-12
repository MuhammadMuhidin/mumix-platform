import { Login } from '@/components/login';

export default async function UnifiedLogin({ searchParams }: PageProps<'/login'>) {
  const { area, password, email } = await searchParams;
  return <Login role={area === 'admin' ? 'ADMIN' : 'CUSTOMER'} passwordChanged={password === 'changed'} setupComplete={password === 'setup'} emailChanged={email === 'changed'} emailSetup={email === 'setup'} />;
}
