import sharp from "sharp";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {tenantTask} from "@/modules/auth/guards";
import {putPhoto,removePhoto,getPhoto} from "@/shared/storage";
import {publicMenuPhotoKey} from "@/modules/order/service";
import {scanUpload} from "@/shared/scanner";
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
// A database timeout or lost COMMIT response leaves retired keys available to retry.
// Only expired, unreferenced keys can be removed. Published keys are never reused.
export async function cleanupPhotos(token:string|undefined){
 try{
  const keys=await tenantTask(token,{owner:true},tx=>tx.$queryRaw<{object_key:string}[]>`SELECT * FROM retired_photo_keys()`);
  for(const {object_key:key} of keys){
   await removePhoto(key);
   await tenantTask(token,{owner:true},(tx,a)=>tx.photoCleanup.deleteMany({where:{tenant_id:a.tenant_id,object_key:key}}));
  }
 }catch{
  console.warn("Pembersihan foto tertunda. Objek akan diperiksa kembali pada perubahan katalog berikutnya.");
 }
}
export async function uploadPhoto(token:string|undefined,id:string,bytes:Uint8Array){
 z.uuid().parse(id);
 const staged=await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
  await tx.menuItem.findFirstOrThrow({where:{tenant_id:a.tenant_id,id,archived_at:null},select:{id:true}});
  const key=a.tenant_id+"/menu/"+randomUUID()+".jpg";
  await tx.$executeRaw`INSERT INTO photo_cleanup(tenant_id,object_key,eligible_at)
   VALUES(${a.tenant_id}::uuid,${key},clock_timestamp()+interval '1 hour')`;
  return key;
 });
 await scanUpload(bytes);
 const photo=await normalizePhoto(bytes);
 await putPhoto(staged,photo);
 await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
  const claimed=await tx.$executeRaw`DELETE FROM photo_cleanup WHERE tenant_id=${a.tenant_id}::uuid AND object_key=${staged} AND eligible_at>clock_timestamp()`;
  if(claimed!==1)throw Error("Unggahan kedaluwarsa.");
  const menu=await tx.menuItem.updateMany({where:{tenant_id:a.tenant_id,id,archived_at:null},data:{photo_key:staged}});
  if(menu.count!==1)throw Error("Menu tidak tersedia.");
  await tx.auditEvent.create({data:{tenant_id:a.tenant_id,actor_id:a.account_id,action:"MENU_PHOTO_UPDATED",details:{menuId:id}}});
 });
 await cleanupPhotos(token);
}
export async function deletePhoto(token:string|undefined,id:string){
 z.uuid().parse(id);
 await tenantTask(token,{write:true,owner:true},async(tx,a)=>{
  const menu=await tx.menuItem.updateMany({where:{tenant_id:a.tenant_id,id,archived_at:null},data:{photo_key:null}});
  if(menu.count!==1)throw Error("Menu tidak tersedia.");
  await tx.auditEvent.create({data:{tenant_id:a.tenant_id,actor_id:a.account_id,action:"MENU_PHOTO_REMOVED",details:{menuId:id}}});
 });
 await cleanupPhotos(token);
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
