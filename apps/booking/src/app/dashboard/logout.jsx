'use client';
import {reloadSessionPage} from '../components/session-navigation';
export default function Logout(){return <button onClick={async()=>{const r=await fetch('/api/logout',{method:'POST'});if(r.ok)reloadSessionPage('/login');}}>Keluar</button>;}
