import sharp from "sharp";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {tenantTask} from "@/modules/auth/guards";
import {putPhoto,removePhoto,getPhoto} from "@/shared/storage";
import {publicMenuPhotoKey} from "@/modules/order/service";
const keyPattern=/^[0-9a-f-]{36}\/menu\/[0-9a-f-]{36}\.jpg$/;
export async function normalizePhoto(bytes:Uint8Array){
 if(!bytes.length||bytes.length>5*1024*1024)throw Error("Ukuran foto tidak valid.");
 const source=sharp(bytes,{limitInputPixels:16_000_000,failOn:"error",animated:false});
 const metadata=await source.metadata();
 if(!["jpeg","png","webp"].includes(metadata.format??"")||(metadata.pages??1)>1)throw Error("Format foto tidak didukung.");
 const image=await source.rotate().resize({width:1000,height:1000,fit:"inside",withoutEnlargement:true}).flatten({background:"white"}).jpeg({quality:82,mozjpeg:true}).toBuffer();
 if(image.length>2_000_000)throw Error("Foto terlalu besar.");
 return image;
}
export async function uploadPhoto(token:string|undefined,id:string,bytes:Uint8Array){
 z.uuid().parse(id);
 // Authenticate before decoding untrusted input or making a storage request.
 await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
  if(!await tx.menuItem.findFirst({where:{tenant_id:a.tenant_id,id,archived_at:null},select:{id:true}}))throw Error("Menu tidak tersedia.");
 });
 const photo=await normalizePhoto(bytes);let staged:string|undefined,old:string|null=null;
 try{
  await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
   const menu=await tx.menuItem.findFirstOrThrow({where:{tenant_id:a.tenant_id,id,archived_at:null}});
   old=menu.photo_key;
   staged=a.tenant_id+"/menu/"+randomUUID()+".jpg";
   await putPhoto(staged,photo);
   await tx.menuItem.updateMany({where:{tenant_id:a.tenant_id,id},data:{photo_key:staged}});
   await tx.auditEvent.create({data:{tenant_id:a.tenant_id,actor_id:a.account_id,action:"MENU_PHOTO_UPDATED",details:{menuId:id}}});
  });
 }catch(e){
  // COMMIT failure can be ambiguous; retain the object if its reference cannot be checked.
  if(staged){const key=staged;const referenced=await tenantTask(token,{owner:true},async(tx,a)=>Boolean(await tx.menuItem.findFirst({where:{tenant_id:a.tenant_id,photo_key:key},select:{id:true}}))).catch(()=>true);if(!referenced)await removePhoto(key).catch(()=>{});}
  throw e;
 }
 if(old&&keyPattern.test(old))await removePhoto(old).catch(()=>{});
}
export async function deletePhoto(token:string|undefined,id:string){
 z.uuid().parse(id);
 const old=await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
  const menu=await tx.menuItem.findFirstOrThrow({where:{tenant_id:a.tenant_id,id,archived_at:null}});
  await tx.menuItem.updateMany({where:{tenant_id:a.tenant_id,id},data:{photo_key:null}});
  await tx.auditEvent.create({data:{tenant_id:a.tenant_id,actor_id:a.account_id,action:"MENU_PHOTO_REMOVED",details:{menuId:id}}});
  return menu.photo_key;
 });
 if(old&&keyPattern.test(old))await removePhoto(old).catch(()=>{});
}
export async function menuPhoto(token:string|undefined,id:string,qr?:{slug:string;token:string}){
 z.uuid().parse(id);
 const key=qr?await publicMenuPhotoKey(qr.slug,qr.token,id):await tenantTask(token,{},async(tx,a)=>{
  const menu=await tx.menuItem.findFirst({where:{tenant_id:a.tenant_id,id,archived_at:null},select:{photo_key:true}});
  return menu?.photo_key;
 });
 if(!key||!keyPattern.test(key))throw Error("Foto tidak tersedia.");
 return getPhoto(key);
}
