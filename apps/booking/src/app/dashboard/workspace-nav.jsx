'use client';
import {useEffect,useState} from 'react';
export default function BookingWorkspaceNav({links}){
 const [current,setCurrent]=useState('');
 useEffect(()=>{const update=()=>setCurrent(location.hash.slice(1)||links[0]?.[0]||'');update();window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[links]);
 return <nav aria-label="Menu utama">{links.map(([id,label])=><a key={id} href={'#'+id} aria-current={current===id?'location':undefined}>{label}</a>)}</nav>;
}
