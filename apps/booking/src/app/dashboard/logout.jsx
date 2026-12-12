'use client';
export default function Logout({area}){
 return <button onClick={async()=>{const r=await fetch('/api/logout?area='+area,{method:'POST'});if(r.ok)window.location.assign(area==='admin'?'/login?area=admin':'/login');}}>Keluar</button>;
}
