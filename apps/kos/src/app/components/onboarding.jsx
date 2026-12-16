import Link from "next/link";
/** @param {{steps: {id:string,label:string,href:string,done:boolean,optional?:boolean}[],title:string,collapsible?:boolean}} props */
export default function Onboarding({steps,title,collapsible=false}){
 const required=steps.filter(s=>!s.optional),completed=required.filter(s=>s.done).length;
 if(required.length===completed)return null;
 const content=<>
  <div className="mumix-onboarding-heading"><div><h2>{title}</h2><p>Persiapan otomatis berdasarkan data yang sudah disimpan.</p></div><strong>{completed}/{required.length}</strong></div>
  <progress max={required.length} value={completed} aria-label="Progres langkah wajib"/>
  <ul>{steps.map(s=><li key={s.id}><span className="mumix-onboarding-icon" data-complete={s.done} aria-hidden="true">{s.done?"✓":"○"}</span><div><strong>{s.label}</strong><small>{s.done?"Selesai":s.optional?"Opsional · dapat dilewati":"Belum selesai"}</small></div>{!s.done&&<Link href={s.href}>Atur <span aria-hidden="true">→</span></Link>}</li>)}</ul>
 </>;
 return <section className="mumix-onboarding" aria-label={title}>{collapsible?<details open><summary className="booking-onboarding-summary">Panduan penyiapan · {completed}/{required.length} selesai</summary>{content}</details>:content}</section>;
}
