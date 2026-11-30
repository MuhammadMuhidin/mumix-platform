"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {type DaySchedule,sameSchedule,validSchedule} from "@/modules/tenant/schedule-draft";

type Row={weekday:number;label:string;value:DaySchedule;unsupported?:boolean};
type Status="saved"|"pending"|"saving"|"invalid"|"error"|"conflict";
type Toast={message:string;error:boolean};
function time(n:number){return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");}
function minutes(value:string){const [h,m]=value.split(":").map(Number);return h*60+m;}

function ScheduleDay({row,notify,trackDirty}:{row:Row;notify:(toast:Toast)=>void;trackDirty:(weekday:number,dirty:boolean)=>void}){
 const [value,setValue]=useState(row.value);
 const [status,setStatus]=useState<Status>("saved");
 const draft=useRef(row.value),saved=useRef(row.value),conflict=useRef<DaySchedule|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),busy=useRef(false),uncertain=useRef(false),mounted=useRef(true);
 useEffect(()=>{
  mounted.current=true;
  return ()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);};
 },[]);
 useEffect(()=>{
  trackDirty(row.weekday,status!=="saved");
  return ()=>trackDirty(row.weekday,false);
 },[row.weekday,status,trackDirty]);

 function clearTimer(){if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}}
 async function flush(){
  if(!mounted.current||busy.current||conflict.current||row.unsupported)return;
  const next=draft.current;
  if(!validSchedule(next)){setStatus("invalid");return;}
  if(!uncertain.current&&sameSchedule(next,saved.current)){setStatus("saved");return;}
  busy.current=true;setStatus("saving");
  let succeeded=false;
  try{
   const response=await fetch("/api/operating-hours",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({weekday:row.weekday,expected:saved.current,value:next})});
   const result=await response.json();
   if(!mounted.current)return;
   if(response.status===409&&result.kind==="conflict"){
    uncertain.current=false;conflict.current=result.value;clearTimer();setStatus("conflict");
    notify({message:"Jadwal "+row.label+" berubah di sesi lain.",error:true});return;
   }
   if(!response.ok||result.kind!=="saved")throw Error("Save failed");
   saved.current=result.value;uncertain.current=false;succeeded=true;
   if(sameSchedule(draft.current,saved.current)){
    clearTimer();setStatus("saved");
    notify({message:"Jadwal "+row.label+" berhasil disimpan.",error:false});
   }else setStatus(validSchedule(draft.current)?"pending":"invalid");
  }catch{
   if(mounted.current){uncertain.current=true;clearTimer();setStatus("error");notify({message:"Jadwal "+row.label+" gagal disimpan.",error:true});}
  }finally{
   busy.current=false;
   if(mounted.current&&succeeded&&!timer.current&&!sameSchedule(draft.current,saved.current)&&validSchedule(draft.current))void flush();
  }
 }
 function change(patch:Partial<DaySchedule>,delay=0){
  const next={...draft.current,...patch};
  draft.current=next;setValue(next);clearTimer();
  if(conflict.current){setStatus("conflict");return;}
  if(!validSchedule(next)){setStatus("invalid");return;}
  if(!busy.current&&!uncertain.current&&sameSchedule(next,saved.current)){setStatus("saved");return;}
  setStatus(busy.current?"saving":"pending");
  if(delay)timer.current=setTimeout(()=>{timer.current=null;void flush();},delay);
  else void flush();
 }
 function resolve(useLatest:boolean){
  if(!conflict.current)return;
  saved.current=conflict.current;conflict.current=null;
  if(useLatest){draft.current=saved.current;setValue(saved.current);setStatus("saved");}
  else void flush();
 }
 const messages:Record<Status,string>={saved:"Tersimpan",pending:"Menunggu penyimpanan…",saving:"Menyimpan…",invalid:"Jam buka dan tutup tidak boleh sama.",error:"Belum tersimpan.",conflict:"Jadwal diubah pada sesi lain. Pilih versi yang ingin digunakan."};
 return <section className="order-schedule-day" aria-label={row.label}>
  <div className="order-schedule-top"><strong>{row.label}</strong><select aria-label={"Status "+row.label} value={value.mode} disabled={row.unsupported} onChange={e=>change({mode:e.target.value as DaySchedule["mode"]})}><option value="custom">Jam khusus</option><option value="full">24 jam</option><option value="closed">Tutup</option></select></div>
  {value.mode==="custom"&&<div className="order-schedule-times">
   <label className="label">Jam buka<input type="time" aria-label={"Jam buka "+row.label} disabled={row.unsupported} value={time(value.open)} onChange={e=>{if(e.target.value)change({open:minutes(e.target.value)},500);}} onBlur={()=>{if(timer.current){clearTimer();void flush();}}}/></label>
   <label className="label">Jam tutup<input type="time" aria-label={"Jam tutup "+row.label} disabled={row.unsupported||value.close===1440} value={time(value.close===1440?0:value.close)} onChange={e=>{if(e.target.value)change({close:minutes(e.target.value)},500);}} onBlur={()=>{if(timer.current){clearTimer();void flush();}}}/></label>
   <label className="small order-schedule-midnight"><input type="checkbox" disabled={row.unsupported} checked={value.close===1440} onChange={e=>change({close:e.target.checked?1440:0})}/> Tutup pukul 24.00</label>
   {value.close<value.open&&<p className="small order-schedule-midnight">Tutup pada hari berikutnya.</p>}
  </div>}
  {row.unsupported?<p className="small error">Jadwal memiliki beberapa sesi. Hubungi admin sebelum mengubahnya.</p>:<p className={"order-schedule-status "+(status==="error"||status==="conflict"||status==="invalid"?"order-schedule-error":"")} aria-live="polite">{messages[status]}</p>}
  {status==="error"&&<button className="secondary" type="button" onClick={()=>void flush()}>Coba lagi</button>}
  {status==="conflict"&&<div className="order-schedule-conflict"><button type="button" className="secondary" onClick={()=>resolve(true)}>Gunakan jadwal terbaru</button><button type="button" onClick={()=>resolve(false)}>Simpan perubahan saya</button></div>}
 </section>;
}
export default function ScheduleEditor({rows}:{rows:Row[]}){
 const [toast,setToast]=useState<Toast|null>(null);
 const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const dirtyDays=useRef(new Set<number>());
 const trackDirty=useCallback((weekday:number,dirty:boolean)=>{if(dirty)dirtyDays.current.add(weekday);else dirtyDays.current.delete(weekday);},[]);
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{if(dirtyDays.current.size){event.preventDefault();event.returnValue="";}};
  const guard=(event:MouseEvent)=>{
   if(!dirtyDays.current.size||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const link=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!(link instanceof HTMLAnchorElement)||link.target==="_blank"||link.hasAttribute("download")||link.getAttribute("href")?.startsWith("#"))return;
   if(!window.confirm("Ada jadwal yang belum tersimpan. Tinggalkan halaman?")){event.preventDefault();event.stopPropagation();}
  };
  window.addEventListener("beforeunload",warn);document.addEventListener("click",guard,true);
  return ()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true);};
 },[]);
 useEffect(()=>()=>{if(toastTimer.current)clearTimeout(toastTimer.current);},[]);
 function notify(message:Toast){
  if(toastTimer.current)clearTimeout(toastTimer.current);
  setToast(message);toastTimer.current=setTimeout(()=>setToast(null),2000);
 }
 return <div className="order-schedule-editor"><p className="small">Perubahan disimpan otomatis per hari. Waktu mengikuti zona waktu outlet.</p>
  {rows.map(row=><ScheduleDay key={row.weekday} row={row} notify={notify} trackDirty={trackDirty}/>)}
  {toast&&<div role={toast.error?"alert":"status"} className={"order-schedule-toast "+(toast.error?"order-schedule-toast-error":"")}>{toast.message}</div>}
 </div>;
}
