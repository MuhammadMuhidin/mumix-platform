"use client";
import {useEffect,useRef,useState} from "react";
import Refresh from "./refresh";
export default function QueueNotice({latest}:{latest:string|null}){
 const prev=useRef(latest);
 const [sound,setSound]=useState(false);
 const [notice,setNotice]=useState("");
 const audio=useRef<AudioContext|null>(null);
 useEffect(()=>{
  const next=latest!==null&&(prev.current===null||latest>prev.current);
  if(next)prev.current=latest;
  if(!next)return;
  const frame=requestAnimationFrame(()=>setNotice("Ada pesanan baru."));
  if(sound&&audio.current?.state==="running"){
   const ctx=audio.current,o=ctx.createOscillator(),g=ctx.createGain();
   o.frequency.value=660;g.gain.value=.05;o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.18);
  }
  return()=>cancelAnimationFrame(frame);
 },[latest,sound]);
 useEffect(()=>()=>{void audio.current?.close();},[]);
 async function toggle(){
  if(sound){setSound(false);return;}
  try{audio.current??=new AudioContext();await audio.current.resume();setSound(true);}catch{setNotice("Suara tidak tersedia pada browser.");}
 }
 return <div className="summary"><Refresh/><span role="status">{notice||"Daftar diperbarui setiap 5 detik."}</span><button className="secondary" onClick={toggle}>{sound?"Matikan suara":"Aktifkan suara"}</button></div>;
}
