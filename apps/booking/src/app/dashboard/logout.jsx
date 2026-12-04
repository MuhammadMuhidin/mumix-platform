'use client';
import {useRouter} from 'next/navigation';
export default function Logout({admin=false}){const router=useRouter();return <button onClick={async()=>{const r=await fetch(admin?'/api/logout?area=admin':'/api/logout',{method:'POST'});if(r.ok){const data=await r.json();if(data.redirectTo)location.assign(data.redirectTo);else router.push('/login');}}}>Keluar</button>;}
