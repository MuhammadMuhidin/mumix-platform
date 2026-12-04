'use client';
import {useEffect,useState} from 'react';

export default function useBookingClock(){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  const refresh=()=>{if(!document.hidden)setNow(Date.now());};
  const timer=setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 return now;
}
