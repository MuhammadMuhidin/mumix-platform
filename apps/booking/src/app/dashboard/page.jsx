import {redirect} from 'next/navigation';
import {currentSession} from '../../server/page-session.mjs';
import Logout from './logout';
import Admin from './admin';
import Owner from './owner';
import Operator from './operator';
import Reports from './reports';
export const dynamic='force-dynamic';
export default async function Dashboard(){const a=await currentSession();if(!a)redirect('/login');return <><section><h1>Dashboard</h1><p>{({admin:'Admin MUMIX',owner:'Pemilik usaha',staff:'Staf'})[a.role]}</p><Logout/></section>{a.role==='admin'&&<Admin/>}{a.role==='owner'&&<Owner/>}{a.role!=='admin'&&<><Operator/><Reports owner={a.role==='owner'}/></>}</>;}
