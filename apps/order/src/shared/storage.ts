import {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand} from "@aws-sdk/client-s3";
import {config} from "./config";
const options=()=>({abortSignal:AbortSignal.timeout(5000)});
export function storageClient(){
 const c=config();return new S3Client({region:"us-east-1",endpoint:c.STORAGE_ENDPOINT,forcePathStyle:true,credentials:{accessKeyId:c.STORAGE_ACCESS_KEY,secretAccessKey:c.STORAGE_SECRET_KEY},maxAttempts:2});
}
export async function putPhoto(key:string,data:Uint8Array){
 const s=storageClient();try{await s.send(new PutObjectCommand({Bucket:config().STORAGE_BUCKET,Key:key,Body:data,ContentType:"image/jpeg"}),options());}finally{s.destroy();}
}
export async function removePhoto(key:string){
 const s=storageClient();try{await s.send(new DeleteObjectCommand({Bucket:config().STORAGE_BUCKET,Key:key}),options());}finally{s.destroy();}
}
export async function getPhoto(key:string){
 const s=storageClient();try{const r=await s.send(new GetObjectCommand({Bucket:config().STORAGE_BUCKET,Key:key}),options());if(!r.Body||!r.ContentLength||r.ContentLength>2_000_000||r.ContentType!=="image/jpeg")throw Error("Invalid image");return await r.Body.transformToByteArray();}finally{s.destroy();}
}
export async function storageReady(){
 const s=storageClient();try{
  const key="_health/ready",body="order-storage-ready";
  await s.send(new PutObjectCommand({Bucket:config().STORAGE_BUCKET,Key:key,Body:body}),options());
  const r=await s.send(new GetObjectCommand({Bucket:config().STORAGE_BUCKET,Key:key}),options());
  if(await r.Body?.transformToString()!==body)throw Error("Storage unavailable");
 }finally{s.destroy();}
}
