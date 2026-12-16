import LoginShell from '../components/login-shell';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Page({searchParams}){const q=await searchParams;return <LoginShell product="MUMIX KOS" description="Kelola kamar, penghuni, tagihan dan pembayaran sewa." password={q.password} email={q.email}><LoginForm/></LoginShell>;}
