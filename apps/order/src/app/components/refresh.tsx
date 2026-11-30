"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";
export default function Refresh({interval=5000}:{interval?:number}){
 const router=useRouter();
 useEffect(()=>{const timer=window.setInterval(()=>{if(document.visibilityState==="visible")router.refresh();},interval);return()=>window.clearInterval(timer);},[router,interval]);
 return null;
}
