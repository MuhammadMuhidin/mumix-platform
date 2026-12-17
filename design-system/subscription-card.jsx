'use client';
import {useId,useRef,useSyncExternalStore} from 'react';

const subscribe=()=>()=>{};
const hydrated=()=>true;
const server=()=>false;

/** Presentation only: amounts, eligibility, feature copy and contact URL are provided by the product.
 * @param {{name:string, price:string, duration:string, reference:string|null, savings:string|null, monthly:string|null, featured:boolean, description:string|null, href:string|null, details:{product:string,features:string[],scope:string,expiry:string}}} props
 */
export default function SubscriptionCard({name,price,duration,reference,savings,monthly,featured,description,href,details}){
 const interactive=useSyncExternalStore(subscribe,hydrated,server);
 const dialog=useRef(null),trigger=useRef(null),title=useId(),heading=useRef(null);
 function openDetails(){
  const modal=dialog.current;
  if(!modal||modal.open)return;
  modal.showModal();
  heading.current?.focus({preventScroll:true});
  modal.scrollTop=0;
 }
 return <article className={'mumix-subscription-card'+(featured?' mumix-subscription-featured':'')}>
  <div className="mumix-subscription-heading"><h3>{name}</h3>{featured&&<span className="mumix-subscription-highlight">Paket unggulan</span>}</div>
  {reference&&<div className="mumix-subscription-reference"><del>{reference}</del>{savings&&<span className="mumix-subscription-saving">Hemat {savings}%</span>}</div>}
  <p className="mumix-subscription-price">{price}</p>
  <p className="mumix-subscription-meta">{duration} · Seluruh fitur</p>
  {monthly&&<p className="mumix-subscription-meta">Setara {monthly} per bulan</p>}
  {description?.trim()&&<p className="mumix-subscription-description">{description}</p>}
  <div className="mumix-subscription-actions">
   <button ref={trigger} disabled={!interactive} className="mumix-subscription-details" type="button" aria-haspopup="dialog" onClick={openDetails}><span aria-hidden="true">ⓘ</span><span>Lihat detail yang didapat</span><span aria-hidden="true">›</span></button>
   {href?<a className="mumix-subscription-cta" href={href} target="_blank" rel="noopener noreferrer">Pilih paket <span aria-hidden="true">→</span></a>:<><button className="mumix-subscription-cta" type="button" disabled>Pilih paket</button><p className="mumix-subscription-meta">Pemesanan WhatsApp belum tersedia.</p></>}
  </div>
  <dialog ref={dialog} className="mumix-subscription-dialog" aria-labelledby={title} onClose={()=>trigger.current?.focus()} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
   <div className="mumix-subscription-dialog-inner"><div className="mumix-subscription-heading"><div><small>{name}</small><h2 ref={heading} id={title} tabIndex={-1}>Detail yang didapat</h2></div></div>
   <h3>Fitur {details.product}</h3><ul>{details.features.map(feature=><li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}</ul>
   <h3>Spesifikasi paket</h3><dl><dt>Cakupan</dt><dd>{details.scope}</dd><dt>Setelah berakhir</dt><dd>{details.expiry}</dd></dl>
   <button className="mumix-subscription-cta" type="button" onClick={()=>dialog.current?.close()}>Tutup</button></div>
  </dialog>
 </article>;
}
