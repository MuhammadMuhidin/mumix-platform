'use client';
import {useRouter} from 'next/navigation';
export default function Logout(){const router=useRouter();return <button onClick={async()=>{const r=await fetch('/api/logout',{method:'POST'});if(r.ok){router.replace('/login');router.refresh();}}}>Keluar</button>;}
