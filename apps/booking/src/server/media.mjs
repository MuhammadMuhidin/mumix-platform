import {S3Client,PutObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {createConnection} from 'node:net';
import {createHash,randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {HttpError} from './db.mjs';
const limit=5*1024*1024;
export async function readImage(req){
 if(!['image/jpeg','image/png','image/webp'].includes(req.headers.get('content-type')))throw new HttpError(415,'Gunakan JPG, PNG atau WebP');
 const declared=Number(req.headers.get('content-length')||0);if(declared>limit)throw new HttpError(413,'Maksimal 5 MB');
 const reader=req.body?.getReader();if(!reader)throw new HttpError(400,'File kosong');
 const chunks=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw new HttpError(413,'Maksimal 5 MB');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 if(!total)throw new HttpError(400,'File kosong');return Buffer.concat(chunks);
}
export async function scan(buf){
 const host=process.env.CLAMAV_HOST;if(!host)throw new HttpError(503,'Pemindai tidak tersedia');
 const answer=await new Promise((resolve,reject)=>{
 const s=createConnection({host,port:Number(process.env.CLAMAV_PORT||3310)});let output='';
 s.setTimeout(20000);s.on('timeout',()=>s.destroy(Error('timeout')));s.on('error',reject);
 s.on('connect',()=>{s.write(Buffer.from('zINSTREAM\0'));for(let off=0;off<buf.length;off+=65536){const chunk=buf.subarray(off,off+65536),n=Buffer.alloc(4);n.writeUInt32BE(chunk.length);s.write(n);s.write(chunk);}s.write(Buffer.alloc(4));});
 s.on('data',v=>{output+=v.toString('utf8');if(output.length>4096)s.destroy(Error('invalid scan response'));else if(output.includes('\0')){resolve(output);s.destroy();}});
 s.on('end',()=>resolve(output));
 }).catch(()=>{throw new HttpError(503,'Pemindai tidak tersedia');});
 if(!/^stream: OK\x00?$/.test(answer.trim()))throw new HttpError(422,'File ditolak oleh pemindai');
}
let client;
function storage(){const {S3_ENDPOINT,S3_ACCESS_KEY,S3_SECRET_KEY,S3_BUCKET}=process.env;if(!S3_ENDPOINT||!S3_ACCESS_KEY||!S3_SECRET_KEY||!S3_BUCKET)throw new HttpError(503,'Penyimpanan tidak tersedia');return {s3:client??=new S3Client({endpoint:S3_ENDPOINT,region:'us-east-1',forcePathStyle:true,credentials:{accessKeyId:S3_ACCESS_KEY,secretAccessKey:S3_SECRET_KEY}}),bucket:S3_BUCKET};}
export async function prepareImage(req){
 const input=await readImage(req);await scan(input);
 let output;try{const im=sharp(input,{limitInputPixels:20000000,failOn:'error'});const m=await im.metadata();if(!['jpeg','png','webp'].includes(m.format)||m.pages>1)throw Error('format');output=await im.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer();}catch{throw new HttpError(422,'Gambar tidak valid');}
 await scan(output);return {bytes:output,sha:createHash('sha256').update(input).digest('hex')};
}
export async function putImage(tenant,prepared){const {s3,bucket}=storage(),key=tenant+'/'+randomUUID()+'.webp';await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:prepared.bytes,ContentType:'image/webp'}));return key;}
export async function imageResponse(key){
 const {s3,bucket}=storage(),obj=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}));
 if(!obj.Body||obj.ContentLength>limit)throw new HttpError(404,'File tidak ditemukan');
 return new Response(await obj.Body.transformToByteArray(),{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}});
}

export async function storageReady(){const {s3,bucket}=storage(),key='_health/ready',bytes=Buffer.from('booking-health');await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes}),{abortSignal:AbortSignal.timeout(4000)});const o=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(4000)});if((await o.Body.transformToString())!=='booking-health')throw Error('Storage readiness failed');}
