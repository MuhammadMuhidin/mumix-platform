import LoginShell from '../components/login-shell';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Page({searchParams}){const q=await searchParams;return <LoginShell product="MUMIX ABSEN" description="Kelola jadwal kerja, kehadiran dan persetujuan izin." password={q.password} email={q.email}><LoginForm/></LoginShell>;}
