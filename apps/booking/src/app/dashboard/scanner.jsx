'use client';
import {useRef,useState,useEffect} from 'react';
export default function Scanner({onScan,disabled=false}){
 const video=useRef(null),stream=useRef(null),timer=useRef(null),generation=useRef(0),starting=useRef(false);
 const [error,setError]=useState(''),[running,setRunning]=useState(false),[pending,setPending]=useState(false);
 function stop(){
  generation.current++;starting.current=false;
  if(timer.current!==null){clearInterval(timer.current);timer.current=null;}
  stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
  if(video.current)video.current.srcObject=null;
  setRunning(false);setPending(false);
 }
 useEffect(()=>()=>{generation.current++;starting.current=false;if(timer.current!==null)clearInterval(timer.current);stream.current?.getTracks().forEach(t=>t.stop());},[]);
 async function start(){
  if(disabled||starting.current||stream.current)return;
  starting.current=true;const seq=++generation.current;setPending(true);setError('');
  try{
   const BarcodeDetector=/** @type {Window & {BarcodeDetector?: new (options: {formats: string[]}) => {detect(source: HTMLVideoElement): Promise<{rawValue: string}[]>}}} */ (window).BarcodeDetector;
   if(!BarcodeDetector||!navigator.mediaDevices?.getUserMedia)throw Error('Pemindai kamera tidak didukung. Gunakan kode manual atau scanner USB.');
   const det=new BarcodeDetector({formats:['qr_code']});
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(seq!==generation.current||!video.current){camera.getTracks().forEach(t=>t.stop());return;}
   stream.current=camera;video.current.srcObject=camera;await video.current.play();
   if(seq!==generation.current)return;
   setRunning(true);setPending(false);starting.current=false;
   let detecting=false;
   timer.current=setInterval(async()=>{
    if(detecting||seq!==generation.current||!video.current)return;
    detecting=true;
    try{const codes=await det.detect(video.current);if(seq!==generation.current)return;if(codes.length){stop();onScan(codes[0].rawValue);}}
    catch{if(seq===generation.current){stop();setError('Pemindaian gagal. Coba lagi atau gunakan kode manual.');}}
    finally{detecting=false;}
   },400);
  }catch(e){if(seq===generation.current){stop();setError(e.name==='NotAllowedError'?'Izin kamera ditolak. Izinkan akses kamera atau gunakan kode manual.':e.message);}}
 }
 return <div className="booking-scanner">
  <div className="booking-scanner-frame" data-running={running}>
   <video ref={video} muted playsInline aria-label="Pratinjau kamera" />
   {!running&&<div className="booking-scanner-placeholder"><span aria-hidden="true">▣</span><p>{pending?'Menyiapkan kamera…':'Kamera belum aktif'}</p></div>}
   {running&&<div className="booking-scanner-target" aria-hidden="true"/>}
  </div>
  <p className="booking-scanner-hint">{running?'Arahkan QR ke dalam bingkai hingga terbaca.':'Aktifkan kamera untuk memindai QR reservasi.'}</p>
  {error&&<p className="booking-checkin-error" role="alert">{error}</p>}
  <button type="button" className={running||pending?'booking-work-secondary':undefined} disabled={disabled} onClick={running||pending?stop:start}>{running?'Hentikan kamera':pending?'Batalkan kamera':'Aktifkan kamera'}</button>
 </div>;
}
