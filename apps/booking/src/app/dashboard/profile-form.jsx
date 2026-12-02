'use client';
import {useState} from 'react';
import {profile} from '../../domain/config.mjs';
import {Modal,Tabs,WorkIcon} from './work-ui';
import {profileDefaults,profileNumbers,profileValidationMessage,scheduleToForm,scheduleFromForm,scheduleDays,scheduleRow,scheduleSummary,updateScheduleRow,leadTimeUnits,leadUnitLabels,leadTimeInput,leadTimeMinutes,leadTimeDescription,ruleGroups,ruleLabels,ruleHints,ruleRange,ruleValues,ruleSimulation} from '../../domain/profile-form.mjs';
function ScheduleActionIcon({name}){
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={name==='edit'?'M12 20h9M16 4l4 4M4 16l-1 5 5-1L21 7l-4-4L4 16z':'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6'}/></svg>;
}
export default function ProfileForm({tenant,busy,onSave}){
 const config={...profileDefaults,...tenant.config};
 const [rows,setRows]=useState(()=>scheduleToForm(config.schedule??[]).map((row,id)=>({...row,id})));
 const [nextId,setNextId]=useState(rows.length);
 const [tab,setTab]=useState('profile'),[editor,setEditor]=useState(null),[bulkDays,setBulkDays]=useState([]),[editorError,setEditorError]=useState('');
 function openSchedule(day=1,row=null,bulk=false){setEditor(row?{...row,mode:'edit'}:{day,start:'09:00',end:'17:00',fullDayConfirmed:false,mode:bulk?'bulk':'add'});setBulkDays(bulk?[day]:[]);setEditorError('');}
 function openCopy(){setEditor({mode:'copy',day:rows[0]?.day??1});setBulkDays([]);setEditorError('');}
 function changeEditor(key,value){setEditor(previous=>updateScheduleRow(previous,key,value));setEditorError('');}
 function toggleDay(day){setBulkDays(previous=>previous.includes(day)?previous.filter(d=>d!==day):[...previous,day]);}
 function applyEditor(){
  if(editor.mode==='copy'){
   const source=rows.filter(row=>row.day===editor.day),targets=bulkDays.filter(day=>day!==editor.day);
   if(!source.length||!targets.length){setEditorError('Pilih hari sumber dan hari tujuan.');return;}
   if(source.some(row=>!scheduleRow(row).valid||(scheduleRow(row).fullDay&&!row.fullDayConfirmed))){setEditorError('Perbaiki jadwal sumber sebelum menyalin.');return;}
   const additions=targets.flatMap(day=>source.map(row=>({...row,day})));
   if(rows.length+additions.length>28){setEditorError('Maksimal 28 jadwal operasional.');return;}
   setRows(previous=>[...previous,...additions.map((row,i)=>({...row,id:nextId+i}))]);setNextId(id=>id+additions.length);setEditor(null);return;
  }
  const parsed=scheduleRow(editor);
  if(!parsed.valid||parsed.duration<=0){setEditorError(parsed.fullDay?'Konfirmasi buka 24 jam.':'Isi jam buka dan tutup yang valid.');return;}
  if(editor.mode==='edit'){const row={id:editor.id,day:editor.day,start:editor.start,end:editor.end,fullDayConfirmed:editor.fullDayConfirmed};setRows(previous=>previous.map(p=>p.id===row.id?row:p));setEditor(null);return;}
  const targets=editor.mode==='bulk'?bulkDays:[editor.day];
  if(!targets.length){setEditorError('Pilih minimal satu hari.');return;}
  if(rows.length+targets.length>28){setEditorError('Maksimal 28 jadwal operasional.');return;}
  const row={start:editor.start,end:editor.end,fullDayConfirmed:editor.fullDayConfirmed};setRows(previous=>[...previous,...targets.map((day,i)=>({...row,day,id:nextId+i}))]);setNextId(id=>id+targets.length);setEditor(null);
 }
 const [error,setError]=useState('');
 const [leads,setLeads]=useState(()=>Object.fromEntries(Object.keys(leadTimeUnits).map(key=>[key,leadTimeInput(key,config[key])])));
 const [retries,setRetries]=useState(String(config.maxRetries));
 const simulation=ruleSimulation(ruleValues(leads,retries));
 function changeLead(key,value){setLeads(previous=>({...previous,[key]:{...previous[key],value}}));}
 function changeUnit(key,unit){setLeads(previous=>{
  const current=previous[key],minutes=leadTimeMinutes(key,current.value,current.unit);
  return {...previous,[key]:Number.isFinite(minutes)?leadTimeInput(key,minutes,unit):{...current,unit}};
 });}

 function submit(e){
  e.preventDefault();if(busy)return;
  const unconfirmed=rows.findIndex(row=>scheduleRow(row).fullDay&&!row.fullDayConfirmed);
  if(unconfirmed!==-1){setTab('hours');setError('Konfirmasi buka 24 jam pada Jadwal '+(unconfirmed+1)+' sebelum menyimpan.');return;}
  const fields=Object.fromEntries(new FormData(e.currentTarget));
  const data={...fields,schedule:scheduleFromForm(rows)};
  for(const [key,label] of profileNumbers){
   if(leadTimeUnits[key]){
    data[key]=leadTimeMinutes(key,fields[key],leads[key].unit);
    if(!Number.isFinite(data[key])){setTab('rules');setError(ruleLabels[key]+' tidak valid. Rentang: '+ruleRange(key)+'.');return;}
   }else data[key]=Number(fields[key]);
  }
  const parsed=profile.safeParse(data);
  if(!parsed.success){const issue=parsed.error.issues[0];setTab(issue.path[0]==='schedule'?'hours':profileNumbers.some(([key])=>key===issue.path[0])||!issue.path.length?'rules':'profile');setError(profileValidationMessage(issue));return;}
  setError('');onSave({action:'profile',data:parsed.data});
 }
 return <><form className="booking-profile-form" onSubmit={submit} onInvalid={e=>{const panel=e.target.closest('[data-profile-tab]');if(panel)setTab(panel.dataset.profileTab);}}>
  <Tabs value={tab} onChange={setTab} items={[[ 'profile','Profil'],['hours','Jam buka'],['rules','Aturan']]}/>
  <div className="booking-profile-section" data-profile-tab="profile" hidden={tab!=='profile'}>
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
  <div className="booking-profile-section" data-profile-tab="hours" hidden={tab!=='hours'}>
   <div className="booking-work-card-head"><h2>Jam operasional</h2><button type="button" className="booking-profile-secondary booking-inline-action" disabled={busy||!rows.length} onClick={openCopy}><WorkIcon name="copy"/> Salin jadwal</button></div>
   <p>Hari tanpa jadwal dianggap tutup, kecuali ada lanjutan dari hari sebelumnya.</p>
   {!rows.length&&<p className="booking-profile-empty">Belum ada jadwal operasional. Tambahkan minimal satu jadwal sebelum menyimpan.</p>}
   <div className="booking-week-list">{[1,2,3,4,5,6,0].map(day=>{
    const periods=rows.filter(row=>row.day===day),overnight=rows.filter(row=>row.day===(day+6)%7&&scheduleRow(row).end>1440);
    return <div key={day} className="booking-week-row" data-closed={!periods.length&&!overnight.length}>
     <strong className="booking-week-day">{scheduleDays[day]}</strong>
     <div className="booking-week-content">
      {overnight.map(row=><small className="booking-week-overnight" key={row.id}>00:00 – {row.end} (lanjutan {scheduleDays[row.day]})</small>)}
      {!periods.length&&!overnight.length&&<p className="booking-week-closed">Tutup</p>}
      {periods.map(row=><div className="booking-week-period" key={row.id}>
       <span className="booking-week-time">{scheduleSummary(row)}</span>
       <div className="booking-week-actions">
        <button type="button" className="booking-work-secondary" disabled={busy} onClick={()=>openSchedule(day,row)} aria-label={'Edit jadwal '+scheduleDays[day]+' '+row.start}><ScheduleActionIcon name="edit"/>Edit</button>
        <button type="button" className="booking-work-secondary" disabled={busy} onClick={()=>setRows(previous=>previous.filter(p=>p.id!==row.id))} aria-label={'Hapus jadwal '+scheduleDays[day]+' '+row.start}><ScheduleActionIcon name="delete"/>Hapus</button>
       </div>
      </div>)}
     </div>
     <button type="button" className="booking-work-secondary booking-week-add" disabled={busy||rows.length>=28} onClick={()=>openSchedule(day)} aria-label={'Tambah jadwal '+scheduleDays[day]}><WorkIcon name="plus"/></button>
    </div>;
   })}</div>
   <div className="booking-week-bottom-actions">
    <button type="button" className="booking-profile-secondary" disabled={busy||rows.length>=28} onClick={()=>openSchedule()} aria-label="+ Tambah jadwal"><WorkIcon name="plus"/>Tambah jadwal</button>
    <button type="button" className="booking-profile-secondary" disabled={busy||rows.length>=28} onClick={()=>openSchedule(1,null,true)}>Atur beberapa hari sekaligus</button>
   </div>
  </div>
  <div className="booking-profile-section" data-profile-tab="rules" hidden={tab!=='rules'}>
   <h2>Aturan reservasi</h2>
   <p className="booking-rule-intro">Aturan ini berlaku untuk reservasi baru. Ketentuan reservasi yang sudah tercatat tidak berubah.</p>
   <div className="booking-rule-groups">{ruleGroups.map(group=><section key={group.title} className="booking-rule-group"><header className="booking-rule-heading"><span className="booking-rule-icon"><WorkIcon name={group.icon}/></span><div><h3>{group.title}</h3><p>{group.description}</p></div></header><div className="booking-rule-fields">{group.keys.map(key=>{
    const title=ruleLabels[key],hintId='booking-rule-'+key;
    if(key==='maxRetries')return <div key={key} className="booking-rule-field"><label htmlFor={key}>{title}</label><select id={key} name={key} value={retries} onChange={e=>setRetries(e.target.value)} aria-describedby={hintId}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} kali</option>)}</select><p id={hintId} className="booking-profile-hint">{ruleHints[key]} Total maksimal {Number(retries)+1} pengiriman.</p></div>;
    const field=leads[key],description=leadTimeDescription(leadTimeMinutes(key,field.value,field.unit));
    return <div className="booking-profile-lead booking-rule-field" key={key}><label htmlFor={key}>{title}</label><div className="booking-profile-times"><input id={key} name={key} type="number" min="0" step="any" value={field.value} onChange={e=>changeLead(key,e.target.value)} aria-describedby={hintId} required/><select aria-label={'Satuan '+title.toLowerCase()} value={field.unit} onChange={e=>changeUnit(key,e.target.value)}>{leadTimeUnits[key].map(unit=><option key={unit} value={unit}>{leadUnitLabels[unit]}</option>)}</select></div><p id={hintId} className="booking-profile-hint">{ruleHints[key]} {description===null?'Rentang: '+ruleRange(key)+'.':''}</p></div>;
   })}</div></section>)}</div>
   <section className="booking-rule-simulation" aria-label="Simulasi reservasi"><h3>Simulasi reservasi</h3><p>Contoh jadwal pukul 14.00–15.00. Simulasi diperbarui ketika aturan diubah, bukan pemeriksaan ketersediaan nyata.</p>{simulation?<><ol className="booking-rule-timeline">{[['Batas terakhir pemesanan',simulation.bookingDeadline],['Check-in mulai tersedia',simulation.earliestCheckin],['Jadwal dimulai',simulation.start],['Akhir toleransi keterlambatan',simulation.lateUntil],['Jadwal berakhir',simulation.end]].map(([label,time])=><li key={label}><strong>{time}</strong><span>{label}</span></li>)}</ol><dl className="booking-rule-sim-facts">{[['Pemesanan paling jauh',simulation.bookingHorizon+' ke depan'],['Waktu pembayaran',simulation.paymentWindow],['Waktu perbaikan',simulation.retryWindow],['Pengiriman ulang bukti',simulation.retries+' kali ('+simulation.totalUploads+' pengiriman total)'],['Target verifikasi',simulation.verificationTarget],['Target persetujuan',simulation.approvalTarget]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p>Waktu pembayaran dan perbaikan tidak melewati awal jadwal. Target persetujuan dibatasi waktu penahanan slot.</p></>:<p role="status">Periksa nilai aturan untuk menampilkan simulasi.</p>}</section>
  </div>
  {error&&<p className="booking-profile-error" role="alert">{error}</p>}
  <div className="booking-profile-footer"><button type="submit" className="booking-profile-save" disabled={busy}>{busy?'Menyimpan…':tab==='rules'?'Simpan perubahan':'Simpan profil'}</button></div>
 </form>{editor&&<Modal title={editor.mode==='copy'?'Salin jadwal':editor.mode==='bulk'?'Atur beberapa hari':editor.mode==='edit'?'Edit jadwal':'Tambah jadwal'} onClose={()=>setEditor(null)} busy={busy}><div className="booking-schedule-editor">
 {editor.mode!=='bulk'&&<label>{editor.mode==='copy'?'Hari sumber':'Hari'}<select value={editor.day} onChange={e=>{changeEditor('day',Number(e.target.value));if(editor.mode==='copy')setBulkDays([]);}}>{scheduleDays.map((day,i)=><option key={day} value={i}>{day}</option>)}</select></label>}
 {['copy','bulk'].includes(editor.mode)&&<div className="booking-bulk-days"><p>{editor.mode==='copy'?'Tambahkan salinan jadwal ke hari tujuan (jadwal lama tetap ada).':'Pilih hari operasional.'}</p>{[1,2,3,4,5,6,0].filter(day=>editor.mode!=='copy'||day!==editor.day).map(day=><label key={day}><input type="checkbox" checked={bulkDays.includes(day)} onChange={()=>toggleDay(day)}/>{scheduleDays[day]}</label>)}</div>}
 {editor.mode!=='copy'&&<><div className="booking-profile-times"><label>Jam buka<input type="time" value={editor.start} onChange={e=>changeEditor('start',e.target.value)}/></label><label>Jam tutup<input type="time" value={editor.end} onChange={e=>changeEditor('end',e.target.value)}/></label></div>{scheduleRow(editor).fullDay&&<label className="booking-profile-checkbox"><input type="checkbox" checked={editor.fullDayConfirmed} onChange={e=>changeEditor('fullDayConfirmed',e.target.checked)}/> Konfirmasi buka 24 jam</label>}<p className="mumix-admin-note" aria-live="polite">{scheduleSummary(editor)}</p></>}
 {editorError&&<p role="alert" className="booking-profile-error">{editorError}</p>}<div className="booking-work-actions"><button type="button" className="booking-work-secondary" onClick={()=>setEditor(null)}>Batal</button><button type="button" disabled={busy} onClick={applyEditor}>Terapkan jadwal</button></div></div></Modal>}</>;
}
