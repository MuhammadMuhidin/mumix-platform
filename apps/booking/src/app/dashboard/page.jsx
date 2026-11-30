import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {session,cookieName} from '../../server/auth.mjs';
import Logout from './logout';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
export const dynamic='force-dynamic';
export default async function Dashboard(){let a;try{a=await session((await cookies()).get(cookieName)?.value,['admin','owner','staff']);}catch{redirect('/login');}return <><section><h1>Dashboard</h1><p>{({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[a.role]}</p><Logout/></section>{a.role==='admin'&&<Admin/>}{a.role==='owner'&&<Owner/>}{a.role!=='admin'&&<><Operator/><Reports owner={a.role==='owner'}/></>}</>;}
