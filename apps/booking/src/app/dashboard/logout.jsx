'use client';
export default function Logout({label="Keluar"}={}){return <button type="button" onClick={async()=>{const r=await fetch('/api/logout',{method:'POST'});if(r.ok)location.assign('/login');}}>{label}</button>;}
