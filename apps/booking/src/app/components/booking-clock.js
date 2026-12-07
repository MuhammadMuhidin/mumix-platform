'use client';
import {useEffect,useState} from 'react';

// A stable render snapshot; refresh periodically and when returning to the tab.
// Mutations still validate the actual current time on the server.
export function useBookingClock(){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  const refresh=()=>setNow(Date.now());
  const timer=setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 return now;
}
