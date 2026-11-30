"use client";
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from "react";
import {ALERT_RATE,cashierAlertSamples} from "@/modules/order/cashier-alert";
import Refresh from "./refresh";

const preferenceEvent="mumix-order-sound-preference";
const fallback=new Map<string,boolean>();
const preferenceKey=(accountId:string)=>"mumix-order:queue-sound:v1:"+accountId;
function readPreference(accountId:string){
 try{return localStorage.getItem(preferenceKey(accountId))==="on";}catch{return fallback.get(accountId)??false;}
}
function writePreference(accountId:string,value:boolean){
 fallback.set(accountId,value);
 try{localStorage.setItem(preferenceKey(accountId),value?"on":"off");}catch{/* Browser storage may be blocked; retain preference for this document. */}
 window.dispatchEvent(new Event(preferenceEvent));
}
function subscribe(listener:()=>void){
 window.addEventListener("storage",listener);
 window.addEventListener(preferenceEvent,listener);
 return ()=>{window.removeEventListener("storage",listener);window.removeEventListener(preferenceEvent,listener);};
}
const serverPreference=()=>false;

export default function QueueNotice({latest,accountId}:{latest:string|null;accountId:string}){
 const prev=useRef(latest);
 const read=useCallback(()=>readPreference(accountId),[accountId]);
 const sound=useSyncExternalStore(subscribe,read,serverPreference);
 const [notice,setNotice]=useState("");
 const [ready,setReady]=useState(false);
 const audio=useRef<AudioContext|null>(null);
 const buffer=useRef<AudioBuffer|null>(null);
 const active=useRef<AudioBufferSourceNode|null>(null);
 const pending=useRef(false);
 const stop=useCallback(()=>{
  const source=active.current;active.current=null;
  if(source){try{source.stop();}catch{/* Already ended. */}source.disconnect();}
 },[]);
 const play=useCallback(()=>{
  const ctx=audio.current;
  if(!ctx||ctx.state!=="running")return false;
  if(active.current)return true;
  try{
   if(!buffer.current){
    const samples=cashierAlertSamples();
    const alert=ctx.createBuffer(1,samples.length,ALERT_RATE);
    alert.getChannelData(0).set(samples);buffer.current=alert;
   }
   const source=ctx.createBufferSource();
   source.buffer=buffer.current;source.connect(ctx.destination);
   source.onended=()=>{if(active.current===source)active.current=null;source.disconnect();};
   active.current=source;source.start();return true;
  }catch{stop();return false;}
 },[stop]);
 const unlock=useCallback(()=>{
  if(!read())return;
  try{
   if(!audio.current){
    const ctx=new AudioContext();audio.current=ctx;
    ctx.onstatechange=()=>{
     if(audio.current!==ctx)return;
     setReady(ctx.state==="running");
     if(ctx.state==="running"&&read()&&pending.current&&play())pending.current=false;
    };
   }
   const ctx=audio.current;
   if(ctx.state==="running"){setReady(true);if(pending.current&&play())pending.current=false;}
   else void ctx.resume().then(()=>{
    if(audio.current!==ctx)return;
    setReady(ctx.state==="running");
    if(read()&&pending.current&&play())pending.current=false;
   }).catch(()=>{/* Autoplay may require another trusted gesture. */});
  }catch{setReady(false);setNotice("Suara tidak tersedia pada browser.");}
 },[play,read]);
 useEffect(()=>{
  if(!sound)return;
  // Resume immediately when allowed, otherwise retry inside a trusted interaction.
  const frame=requestAnimationFrame(unlock);
  document.addEventListener("pointerdown",unlock);
  document.addEventListener("keydown",unlock);
  return ()=>{
   cancelAnimationFrame(frame);
   document.removeEventListener("pointerdown",unlock);
   document.removeEventListener("keydown",unlock);
   pending.current=false;stop();
  };
 },[sound,unlock,stop]);
 useEffect(()=>()=>{
  pending.current=false;stop();buffer.current=null;
  const ctx=audio.current;audio.current=null;
  if(ctx){ctx.onstatechange=null;void ctx.close().catch(()=>{});}
 },[stop]);
 useEffect(()=>{
  const next=latest!==null&&(prev.current===null||latest>prev.current);
  if(!next)return;
  prev.current=latest;
  const frame=requestAnimationFrame(()=>setNotice("Ada pesanan baru."));
  if(sound&&!play())pending.current=true;
  return()=>cancelAnimationFrame(frame);
 },[latest,sound,play]);
 function toggle(){
  if(sound){writePreference(accountId,false);pending.current=false;stop();return;}
  writePreference(accountId,true);unlock();
 }
 return <div className="order-queue-notice"><Refresh/><span role="status">{notice||"Daftar diperbarui setiap 5 detik."}</span><button type="button" className="secondary order-sound-toggle" aria-pressed={sound} onClick={toggle}>{sound?"Matikan suara":"Aktifkan suara"}</button>{sound&&!ready?<span className="small order-sound-hint">Suara aktif. Ketuk halaman jika browser meminta izin audio.</span>:null}</div>;
}
