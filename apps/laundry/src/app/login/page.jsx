import LoginShell from '../components/login-shell';
import LoginForm from './login-form';
import Link from 'next/link';
import {signupEnabled} from '../../server/signup.mjs';
export const dynamic='force-dynamic';
export default async function Page({searchParams}){const q=await searchParams;return <LoginShell product="MUMIX LAUNDRY" description="Kelola penerimaan cucian, pengerjaan dan pengambilan." password={q.password} email={q.email}><LoginForm/>{await signupEnabled()&&<Link href="/register">Coba gratis 30 hari</Link>}</LoginShell>;}
