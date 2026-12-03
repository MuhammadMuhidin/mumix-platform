'use client';
export default function Logout(){return <button onClick={async()=>{const r=await fetch('/api/logout',{method:'POST'});if(r.ok){const data=await r.json();location.assign(data.redirectTo||'/login');}}}>Keluar</button>;}
