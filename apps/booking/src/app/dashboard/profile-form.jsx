'use client';
import {useState} from 'react';
import {profile} from '../../domain/config.mjs';
import {profileDefaults,profileNumbers,profileValidationMessage,scheduleToForm,scheduleFromForm,scheduleDays,scheduleRow,scheduleSummary,updateScheduleRow,leadTimeUnits,leadUnitLabels,leadTimeInput,leadTimeMinutes,leadTimeDescription} from '../../domain/profile-form.mjs';
export default function ProfileForm({tenant,busy,onSave}){
 const config={...profileDefaults,...tenant.config};
 const [rows,setRows]=useState(()=>scheduleToForm(config.schedule??[]).map((row,id)=>({...row,id})));
 const [nextId,setNextId]=useState(rows.length);
 const [error,setError]=useState('');
 const [leads,setLeads]=useState(()=>Object.fromEntries(Object.keys(leadTimeUnits).map(key=>[key,leadTimeInput(key,config[key])])));
 function changeLead(key,value){setLeads(previous=>({...previous,[key]:{...previous[key],value}}));}
 function changeUnit(key,unit){setLeads(previous=>{
  const current=previous[key],minutes=leadTimeMinutes(key,current.value,current.unit);
  return {...previous,[key]:Number.isFinite(minutes)?leadTimeInput(key,minutes,unit):{...current,unit}};
 });}
 function change(id,key,value){setRows(previous=>previous.map(row=>row.id===id?updateScheduleRow(row,key,value):row));}
 function add(){setRows(previous=>[...previous,{id:nextId,day:1,start:'09:00',end:'17:00',fullDayConfirmed:false}]);setNextId(id=>id+1);}
 function submit(e){
  e.preventDefault();if(busy)return;
  const unconfirmed=rows.findIndex(row=>scheduleRow(row).fullDay&&!row.fullDayConfirmed);
  if(unconfirmed!==-1){setError('Konfirmasi buka 24 jam pada Jadwal '+(unconfirmed+1)+' sebelum menyimpan.');return;}
  const fields=Object.fromEntries(new FormData(e.currentTarget));
  const data={...fields,schedule:scheduleFromForm(rows)};
  for(const [key,label] of profileNumbers){
   if(leadTimeUnits[key]){
    data[key]=leadTimeMinutes(key,fields[key],leads[key].unit);
    if(!Number.isFinite(data[key])){setError(label.replace(' (menit)','')+' tidak valid. '+(key==='leadMin'?'Gunakan 0 hingga 7 hari.':'Gunakan minimal 1 menit (dalam jam/hari) hingga 365 hari.'));return;}
   }else data[key]=Number(fields[key]);
  }
  const parsed=profile.safeParse(data);
  if(!parsed.success){setError(profileValidationMessage(parsed.error.issues[0]));return;}
  setError('');onSave({action:'profile',data:parsed.data});
 }
 return <form className="booking-profile-form" onSubmit={submit}>
  <div className="booking-profile-section">
   <h2>Informasi usaha</h2>
   <label>Alamat reservasi (slug)<input name="slug" defaultValue={tenant.slug||''} readOnly={!!tenant.published_at} minLength={3} maxLength={63} required/></label>
   {tenant.published_at&&<small>Alamat reservasi terkunci setelah publikasi.</small>}
   <label>Nama usaha<input name="name" defaultValue={tenant.name} maxLength={150} required/></label>
   <label>Zona waktu<select name="timezone" defaultValue={tenant.timezone}>{['Asia/Jakarta','Asia/Pontianak','Asia/Makassar','Asia/Jayapura'].map(zone=><option key={zone}>{zone}</option>)}</select></label>
   <label>Deskripsi usaha<textarea name="description" rows={3} maxLength={3000} defaultValue={config.description}/></label>
   <label>Alamat usaha<textarea name="address" rows={2} maxLength={3000} defaultValue={config.address}/></label>
   <label>Kontak<input name="contact" defaultValue={config.contact} maxLength={150}/></label>
   <label>Tautan Google Maps<input name="maps" type="url" defaultValue={config.maps} maxLength={2000} placeholder="https://maps.app.goo.gl/..."/></label>
   <label>Warna halaman reservasi<input name="accent" type="color" defaultValue={config.accent}/></label>
  </div>
  <div className="booking-profile-section">
   <h2>Jam operasional</h2>
   <p>Tambahkan jam buka untuk setiap hari operasional. Hari tanpa jadwal dianggap tutup, kecuali ada lanjutan dari hari sebelumnya. Untuk beberapa sesi dalam satu hari, tambahkan jadwal lagi.</p><p className="mumix-admin-note">Jam tutup yang lebih awal otomatis dianggap hari berikutnya (contoh 22:00–02:00). Untuk buka 24 jam, samakan jam buka dan tutup lalu konfirmasi.</p>
   {!rows.length&&<p className="booking-profile-empty">Belum ada jadwal operasional. Tambahkan minimal satu jadwal sebelum menyimpan.</p>}
   {rows.map((row,index)=><fieldset className="booking-profile-period" key={row.id}>
    <legend>Jadwal {index+1}</legend>
    <label>Hari<select value={row.day} onChange={e=>change(row.id,'day',Number(e.target.value))}>{scheduleDays.map((day,i)=><option key={day} value={i}>{day}</option>)}</select></label>
    <div className="booking-profile-times">
     <label>Jam buka<input type="time" value={row.start} onChange={e=>change(row.id,'start',e.target.value)} required/></label>
     <label>Jam tutup<input type="time" value={row.end} onChange={e=>change(row.id,'end',e.target.value)} required/></label>
    </div>
    {scheduleRow(row).fullDay&&<label className="booking-profile-checkbox"><input type="checkbox" checked={row.fullDayConfirmed===true} onChange={e=>change(row.id,'fullDayConfirmed',e.target.checked)}/> Konfirmasi buka 24 jam</label>}
    {scheduleSummary(row)&&<p className="mumix-admin-note" aria-live="polite">{scheduleSummary(row)}</p>}
    <button type="button" className="booking-profile-secondary" disabled={busy} onClick={()=>setRows(previous=>previous.filter(p=>p.id!==row.id))}>Hapus jadwal {index+1}</button>
   </fieldset>)}
   <button type="button" className="booking-profile-secondary" disabled={busy||rows.length>=28} onClick={add}>+ Tambah jadwal</button>
  </div>
  <div className="booking-profile-section">
   <h2>Aturan reservasi</h2>
   <div className="booking-profile-numbers">{profileNumbers.map(([key,label,min,max])=>{
    if(!leadTimeUnits[key])return <label key={key}>{key==='maxRetries'?label+' (kali)':label}<input name={key} type="number" min={min} max={max} step={1} defaultValue={config[key]} required/></label>;
    const title=label.replace(' (menit)',''),field=leads[key],description=leadTimeDescription(leadTimeMinutes(key,field.value,field.unit));
    return <div key={key}><div className="booking-profile-times"><label>{title}<input name={key} type="number" min="0" step="any" value={field.value} onChange={e=>changeLead(key,e.target.value)} required/></label><label>Satuan<select aria-label={'Satuan '+title.toLowerCase()} value={field.unit} onChange={e=>changeUnit(key,e.target.value)}>{leadTimeUnits[key].map(unit=><option key={unit} value={unit}>{leadUnitLabels[unit]}</option>)}</select></label></div><p className="mumix-admin-note">{description!==null?(key==='leadMin'?'Jarak minimal: ':'Batas pemesanan: ')+description+(key==='leadMax'?' ke depan.':'.'):(key==='leadMin'?'Rentang 0–7 hari.':'Rentang 1 menit–365 hari.')}</p></div>;
   })}</div>
  </div>
  {error&&<p className="booking-profile-error" role="alert">{error}</p>}
  <button type="submit" className="booking-profile-save" disabled={busy}>{busy?'Menyimpan…':'Simpan profil'}</button>
 </form>;
}
