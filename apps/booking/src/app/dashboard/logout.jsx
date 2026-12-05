'use client';
export default function Logout(){return <button onClick={async()=>{const r=await fetch('/api/logout',{method:'POST'});if(r.ok)window.location.replace('/login');}}>Keluar</button>;}
