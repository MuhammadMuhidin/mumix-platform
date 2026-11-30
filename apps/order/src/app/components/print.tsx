"use client";
import {Icon} from "./icons";
export default function Print(){return <button className="secondary no-print" onClick={()=>window.print()}><Icon name="print" size={16}/> Cetak</button>;}
