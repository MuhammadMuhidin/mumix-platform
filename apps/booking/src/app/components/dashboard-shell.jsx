'use client';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
const labels={Cash:'Kas',Order:'Resto',Booking:'Reservasi',Kos:'Kos',Laundry:'Laundry',Absen:'Absen'};
const brands={
 Kos:'M3 11 12 3l9 8v10H3zM9 21v-7h6v7',
 Laundry:'M5 3h14v18H5zM5 8h14M8 5.5h.01M11 5.5h.01M12 10a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
 Absen:'M5 4h14v17H5zM9 3v3M15 3v3M5 8h14M8 14l3 3 5-6',
 Cash:'M3 6h18v13H3zM3 10h18M15 14h6M17 14h.01',
 Order:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4',
 Booking:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16m-12 5 3 3 5-5'
};
const navigationIcons = {
 account: 'M6 21v-2a6 6 0 0 1 12 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
 activity: 'M3 12h4l3-7 4 14 3-7h4',
 calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5 3 3 5-5',
 chart: 'M4 3v17h16M8 16v-4m4 4V7m4 9v-6',
 clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
 document: 'M6 3h9l3 3v15H6zM9 9h6m-6 4h6m-6 4h4',
 globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-4 5-4 13 0 18m0-18c4 5 4 13 0 18',
 home: brands.Kos,
 image: 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M9 9h.01',
 location: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 orders: 'M5 7h14v14H5zM8 7V5a4 4 0 0 1 8 0v2',
 settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
 wallet: brands.Cash,
};
/** @param {{name: keyof typeof navigationIcons}} props */
export function DashboardNavIcon({name}) {
 return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={navigationIcons[name]}/></svg>;
}

/** Presentation only; callers own authorization and account actions.
 * @param {{product:keyof typeof brands,role:string,identity?:string,navigation:import('react').ReactNode,account:import('react').ReactNode,children:import('react').ReactNode}} props
 */
export default function DashboardShell({product,role,identity,navigation,account,children}){
 const [open,setOpen]=useState(false);
 const drawer=useRef(/** @type {HTMLDialogElement|null} */(null));
 const trigger=useRef(/** @type {HTMLButtonElement|null} */(null));
 const menu=useRef(/** @type {HTMLDetailsElement|null} */(null));
 const id=useId(),contentId=useId(),icon=brands[product];
 useEffect(()=>{
  const media=window.matchMedia('(max-width:44rem)');
  const resize=()=>{if(!media.matches)drawer.current?.close();};
  const outside=(/** @type {PointerEvent} */ e)=>{if(menu.current&&!menu.current.contains(/** @type {Node} */(e.target)))menu.current.open=false;};
  const escape=(/** @type {KeyboardEvent} */ e)=>{if(e.key==='Escape'&&menu.current?.open){menu.current.open=false;menu.current.querySelector('summary')?.focus();}};
  media.addEventListener('change',resize);document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{media.removeEventListener('change',resize);document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[]);
 useEffect(()=>{if(!open)return;const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=before;};},[open]);
 return <div className="mumix-shared-dashboard" data-dashboard-product={product.toLowerCase()}>
  <a className="mumix-dashboard-skip" href={`#${contentId}`}>Lewati ke konten</a>
  <header className="mumix-dashboard-bar"><div className="mumix-dashboard-brand-group">
   <button ref={trigger} className="mumix-dashboard-menu-trigger" type="button" aria-label="Buka menu" aria-expanded={open} aria-controls={id} onClick={()=>{if(menu.current)menu.current.open=false;drawer.current?.showModal();setOpen(true);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
   <Link href="/" className="mumix-dashboard-brand"><span className="mumix-dashboard-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon}/></svg></span><span>MUMIX <b>{labels[product]}</b></span></Link>
  </div><details ref={menu} className="mumix-dashboard-account"><summary aria-label="Buka menu akun"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg><span className="mumix-dashboard-account-label">Akun</span></summary><div className="mumix-dashboard-account-popover"><strong>{role}</strong>{identity&&<span className="mumix-dashboard-identity">{identity}</span>}<div className="mumix-dashboard-account-actions" onClick={e=>{
    if(!(e.target instanceof Element))return;
    const action=e.target.closest('a[href],button');
    // Form actions close on submit, without interfering with the logout handler.
    if(action instanceof HTMLButtonElement&&(action.disabled||action.type==='reset'||(action.type==='submit'&&action.form)||action.hasAttribute('data-keep-account-menu')))return;
    if(action&&menu.current)menu.current.open=false;
   }} onSubmit={()=>{if(menu.current)menu.current.open=false;}}>{account}</div></div></details></header>
  <div className="mumix-dashboard-grid">
   <div className="mumix-dashboard-side">
    <div className="mumix-dashboard-context">{identity&&<strong>{identity}</strong>}<span>{role}</span></div>
    {navigation}
   </div>
   <div className="mumix-dashboard-content" id={contentId} tabIndex={-1}>{children}</div>
  </div>
  <dialog ref={drawer} id={id} className="mumix-dashboard-drawer" aria-label="Menu utama" onClose={()=>{setOpen(false);if(window.matchMedia('(max-width:44rem)').matches)trigger.current?.focus();}} onClick={e=>{if(e.target===e.currentTarget)drawer.current?.close();}}>
   <div className="mumix-dashboard-drawer-inner"><div className="mumix-dashboard-drawer-heading"><strong>Menu utama</strong><button type="button" onClick={()=>drawer.current?.close()}>Tutup</button></div>{open&&<div onClick={e=>{if(e.target instanceof Element&&e.target.closest('a[href]'))drawer.current?.close();}}>{navigation}</div>}</div>
  </dialog>
 </div>;
}
