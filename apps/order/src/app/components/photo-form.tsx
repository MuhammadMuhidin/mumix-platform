"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
export default function PhotoForm({id,hasPhoto}:{id:string;hasPhoto:boolean}){
 const router=useRouter(),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[revision,setRevision]=useState(0);
 async function upload(remove=false){
  if(busy||(!remove&&!file))return;
  setBusy(true);setMessage("");
  try{
   const response=await fetch("/api/menu-photo/"+id,remove?{method:"DELETE"}:{method:"PUT",headers:{"Content-Type":file!.type},body:file});
   if(!response.ok)throw Error(await response.text());
   setFile(null);setMessage(remove?"Foto dihapus.":"Foto disimpan.");setRevision(x=>x+1);router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:"Foto gagal disimpan.");}finally{setBusy(false);}
 }
 return <div className="panel stack"><h3>Foto menu</h3>{hasPhoto?<Image unoptimized src={"/api/menu-photo/"+id+"?v="+revision} width={240} height={180} alt="Foto menu" style={{objectFit:"cover",borderRadius:8,maxWidth:"100%"}}/>:null}<label className="label">JPEG, PNG atau WebP · maksimal 5 MiB<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></label><button disabled={busy||!file} onClick={()=>upload()}>Unggah foto</button>{hasPhoto?<button className="secondary" disabled={busy} onClick={()=>{if(window.confirm("Hapus foto menu ini?"))void upload(true);}}>Hapus foto</button>:null}<p role="status" className={message.startsWith("Foto disimpan")||message.startsWith("Foto dihapus")?"success-message":"small"}>{message}</p></div>;
}
