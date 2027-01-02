import Link from 'next/link';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import DashboardShell, {DashboardNavIcon} from '../components/dashboard-shell';
import PaginationControls from '../components/pagination-controls';
import {identity,sessionCookies} from '../../server/auth.mjs';
import {overview} from '../../server/admin.mjs';
import {profile,readModel} from '../../server/read.mjs';
import Workspace from './workspace';
import Reports from './reports';
import BusinessProfile from './business-profile';
import {AdminPanel} from './operations-workspace';
import {PasswordForm,Logout,dateTime} from './operations-form';
import {signup} from '../../server/signup.mjs';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
const names={"profile":"Profil usaha","reports":"Laporan","assignments":"Kehadiran","sites":"Lokasi dan QR","shifts":"Shift","absences":"Izin, sakit dan cuti","corrections":"Koreksi","operators":"Karyawan"};
/** @type {Record<string, import("react").ComponentProps<typeof DashboardNavIcon>["name"]>} */
const icons={profile:'settings', reports:'chart', assignments:'calendar', sites:'location', shifts:'clock', absences:'document', corrections:'document', operators:'account', customers:'account', plans:'wallet'};
export default async function Page({searchParams}){
 const q=await searchParams,area=q.area==='admin'?'admin':'customer',jar=await cookies(),raw=jar.get(sessionCookies[area])?.value,actor=await identity(raw,area);if(!actor)redirect('/login');
 const base=area==='admin'?'/dashboard?area=admin':'/dashboard';
 const page=Math.min(100000,Math.max(1,Number.isSafeInteger(Number(q.page))?Number(q.page):1));
 const password=q.view==='account'||actor.must_change_password;
 let role=actor.role==='ADMIN'?'Admin MUMIX':actor.role==='OWNER'?'Pemilik':actor.role==='EMPLOYEE'?'Karyawan':'Staf';
 let navigation,content,who;
 if(password){navigation=<nav><Link href={base}>Dashboard</Link></nav>;content=<PasswordForm area={area} requiredChange={actor.must_change_password} relogin={actor.role==='OWNER'}/>;}
 else if(area==='admin'){const query=typeof q.q==='string'?q.q.slice(0,100):'',account=['aktif','nonaktif'].includes(q.account)?q.account:'',status=['aktif','segera','menunggu','kedaluwarsa','nonaktif','uji-coba'].includes(q.status)?q.status:'',month=typeof q.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)?q.month:undefined,view=['customers','activate','plans','history','monitoring','settings'].includes(q.view)?q.view:'summary',data=await overview(raw,{q:query,page,account,status,month}),adminNames={summary:'Ringkasan',customers:'Pelanggan',activate:'Buat akun pelanggan',plans:'Paket langganan',history:'Riwayat langganan',monitoring:'Monitoring',settings:'Pengaturan'},adminIcons={summary:'chart',customers:'account',activate:'plus',plans:'wallet',history:'document',monitoring:'activity',settings:'settings'};navigation=<nav aria-label="Menu administrator">{Object.entries(adminNames).map(([v,label])=><Link key={v} href={base+'&view='+v} aria-current={v===view?'page':undefined}>{adminIcons[v]&&<DashboardNavIcon name={adminIcons[v]}/>}{label}</Link>)}</nav>;content=<div className="workspace"><div className="mumix-dashboard-heading"><p className="muted">Admin MUMIX</p><h1>{adminNames[view]}</h1></div><AdminPanel key={view} view={view} data={data} query={query} page={page} account={account} status={status} month={month}/></div>;}
 else {const p=await profile(raw),outlet=p.outlet,trial=actor.role==='OWNER'?await signup.trialStatus(raw):null;who=outlet.name;const allowed=Object.keys(names).filter(v=>actor.role==='OWNER'||!["profile","sites","shifts","operators"].includes(v));const view=typeof q.view==='string'&&allowed.includes(q.view)?q.view:'assignments';const data=['reports','profile'].includes(view)?null:await readModel(raw,{view,page});navigation=<nav aria-label="Menu usaha">{allowed.map(v=><Link key={v} href={'/dashboard?view='+v} aria-current={v===view?'page':undefined}><DashboardNavIcon name={icons[v]}/>{names[v]}</Link>)}</nav>;content=<div className="workspace"><div className="mumix-dashboard-heading"><p className="muted">{outlet.name}</p><h1>{names[view]}</h1>{trial?.active&&<p role="status">Uji coba aktif sampai {dateTime(trial.ends_at)} WIB.{trial.paid_scheduled?' Paket berbayar dimulai setelahnya.':''}</p>}{!actor.entitled&&<p role="status">Langganan tidak aktif. Histori tetap dapat dilihat; perubahan data dibatasi.</p>}</div>{view==='profile'?<BusinessProfile outlet={outlet} entitled={actor.entitled}/>:view==='reports'?<Reports owner={actor.role==='OWNER'}/>:<><Workspace key={view+'-'+page} view={view} rows={data.rows} actor={actor} outlet={outlet}/><PaginationControls page={page} previousHref={page>1?'/dashboard?view='+view+'&page='+(page-1):undefined} nextHref={data?.hasNext?'/dashboard?view='+view+'&page='+(page+1):undefined}/></>}</div>;}
 return <DashboardShell product="Absen" role={role} identity={who} navigation={navigation} account={<><Link href={base+(area==='admin'?'&':'?')+'view=account'}>Ganti kata sandi</Link><Logout area={area}/></>}>{content}</DashboardShell>;
}
