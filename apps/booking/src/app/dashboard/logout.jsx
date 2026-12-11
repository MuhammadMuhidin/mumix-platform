'use client';
import {useRouter} from 'next/navigation';
export default function Logout({area}){
 const router=useRouter();
 return <button onClick={async()=>{const r=await fetch('/api/logout?area='+area,{method:'POST'});if(r.ok)router.push(area==='admin'?'/login?area=admin':'/login');}}>Keluar</button>;
}
