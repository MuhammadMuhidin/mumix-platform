'use client';
import {ActionForm} from './operations-form';
export default function BusinessProfile({outlet,entitled}){
 const fields=[{name:'name',label:'Nama usaha',default:outlet.name,max:160},{name:'address',label:'Alamat',type:'textarea',optional:true,max:500,default:outlet.address},{name:'contact',label:'Kontak WhatsApp',optional:true,max:15,default:outlet.contact},{name:'timezone',label:'Zona waktu',type:'select',default:outlet.timezone,options:[['Asia/Jakarta','WIB — Jakarta'],['Asia/Pontianak','WIB — Pontianak'],['Asia/Makassar','WITA'],['Asia/Jayapura','WIT']]}];
 return <section className="workspace-panel"><h2>Profil usaha</h2><p className="muted">Zona waktu tidak dapat diubah setelah histori operasional terbentuk.</p><p>Slug: {outlet.slug}</p><ActionForm action="saveProfile" fields={fields} disabled={!entitled}/></section>;
}
