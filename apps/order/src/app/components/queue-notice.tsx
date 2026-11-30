"use client";
import {useEffect,useRef,useState} from "react";
import Refresh from "./refresh";
export default function QueueNotice({ids}:{ids:string[]}){
 const prev=useRef(new Set(ids));
 const [sound,setSound]=useState(false);
 const [notice,setNotice]=useState("");
 const audio=useRef<AudioContext|null>(null);
 useEffect(()=>{
  const next=ids.filter(id=>!prev.current.has(id));
  prev.current=new Set(ids);
  if(!next.length)return;
  const frame=requestAnimationFrame(()=>setNotice(next.length+" pesanan baru."));
  if(sound&&audio.current?.state==="running"){
   const ctx=audio.current,o=ctx.createOscillator(),g=ctx.createGain();
   o.frequency.value=660;g.gain.value=.05;o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.18);
  }
  return()=>cancelAnimationFrame(frame);
 },[ids,sound]);
 useEffect(()=>()=>{void audio.current?.close();},[]);
 async function toggle(){
  if(sound){setSound(false);return;}
  try{audio.current??=new AudioContext();await audio.current.resume();setSound(true);}catch{setNotice("Suara tidak tersedia pada browser.");}
 }
 return <div className="summary"><Refresh/><span role="status">{notice||"Daftar diperbarui setiap 5 detik."}</span><button className="secondary" onClick={toggle}>{sound?"Matikan suara":"Aktifkan suara"}</button></div>;
}
