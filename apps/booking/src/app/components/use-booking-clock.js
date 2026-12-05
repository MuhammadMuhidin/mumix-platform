'use client';
import {useEffect,useState} from 'react';

// Keep time-dependent presentation stable within each render.
export function useBookingClock(){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  const tick=()=>setNow(Date.now());
  const id=setInterval(tick,1000);
  document.addEventListener('visibilitychange',tick);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick);};
 },[]);
 return now;
}
