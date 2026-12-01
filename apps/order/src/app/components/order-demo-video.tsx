"use client";
import {useEffect,useRef,useState} from "react";

const source="/demo/order-flow.mp4";

export default function OrderDemoVideo(){
 const ref=useRef<HTMLVideoElement>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const video=ref.current;
  if(!video)return;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible=false,manualPause=false,automaticPause=false,disposed=false;
  const fullscreen=()=>document.fullscreenElement===video||Boolean((video as HTMLVideoElement&{webkitDisplayingFullscreen?:boolean}).webkitDisplayingFullscreen);
  const focused=()=>!document.hidden&&(visible||fullscreen());
  function stop(){
   if(!video!.paused){automaticPause=true;video!.pause();}
  }
  function sync(){
   if(disposed)return;
   if(!focused()){stop();return;}
   if(!manualPause&&!reduced.matches&&video!.paused){
    // Native controls remain available if the browser denies autoplay.
    void video!.play().catch(()=>{});
   }
  }
  function onPause(){
   if(automaticPause){automaticPause=false;return;}
   if(focused())manualPause=true;
  }
  function onPlay(){
   manualPause=false;
   if(document.hidden)stop();
  }
  video.defaultMuted=true;
  video.muted=true;
  video.addEventListener("pause",onPause);
  video.addEventListener("play",onPlay);
  const observer=typeof IntersectionObserver!=="undefined"?new IntersectionObserver(entries=>{
   visible=entries[0]?.isIntersecting===true&&entries[0].intersectionRatio>=0.3;
   sync();
  },{threshold:[0,0.3]}):null;
  observer?.observe(video);
  document.addEventListener("visibilitychange",sync);
  document.addEventListener("fullscreenchange",sync);
  video.addEventListener("webkitendfullscreen",sync);
  reduced.addEventListener("change",sync);
  return ()=>{
   disposed=true;observer?.disconnect();
   document.removeEventListener("visibilitychange",sync);
   document.removeEventListener("fullscreenchange",sync);
   video.removeEventListener("webkitendfullscreen",sync);
   reduced.removeEventListener("change",sync);
   video.removeEventListener("pause",onPause);
   video.removeEventListener("play",onPlay);
   video.pause();
  };
 },[]);
 return <figure className="hero-art order-demo" aria-label="Demo alur pemesanan Mumix Order">
  <figcaption className="order-demo-heading"><strong>Lihat cara kerja Mumix Order</strong><span>Dari QR meja hingga laporan penjualan</span></figcaption>
  <video ref={ref} className="order-demo-video" src={source} poster="/demo/order-flow.jpg" width={720} height={1280} muted playsInline controls loop preload="none" aria-label="Video demonstrasi alur pesanan, 1 menit 14 detik" onError={()=>setFailed(true)}/>
  {failed?<p className="order-demo-note" role="status">Video belum dapat diputar. <a href={source}>Buka video secara langsung</a>.</p>:null}
  <p className="order-demo-note">Simulasi alur pemesanan · bukan transaksi aktual</p>
 </figure>;
}
