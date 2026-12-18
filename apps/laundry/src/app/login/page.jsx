import LoginShell from '../components/login-shell';
import LoginForm from './login-form';
export const dynamic='force-dynamic';
export default async function Page({searchParams}){const q=await searchParams;return <LoginShell product="MUMIX LAUNDRY" description="Kelola penerimaan cucian, pengerjaan dan pengambilan." password={q.password} email={q.email}><LoginForm/></LoginShell>;}
