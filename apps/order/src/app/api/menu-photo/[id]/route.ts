import {identity} from "@/modules/auth/guards";
import {sessionToken,checkOrigin} from "@/shared/page-auth";
import {menuPhoto,uploadPhoto,deletePhoto} from "@/modules/catalog/photo";
import {ScannerError} from "@/shared/scanner";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {id}=await params,q=new URL(request.url).searchParams,slug=q.get("slug"),token=q.get("token");
  if(Boolean(slug)!==Boolean(token))throw Error();
  const photo=await menuPhoto(await sessionToken("customer"),id,slug&&token?{slug,token}:undefined);
  return new Response(new Uint8Array(photo),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return new Response("Tidak tersedia.",{status:404});}
}
export async function PUT(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  await checkOrigin();
  const session=await sessionToken("customer"),actor=await identity(session);
  if(!actor||actor.role!=="OWNER"||!actor.entitled||actor.must_change_password)return new Response("Akses ditolak.",{status:403});
  if(!["image/jpeg","image/png","image/webp"].includes(request.headers.get("content-type")??""))return new Response("Format tidak didukung.",{status:415});
  const reader=request.body?.getReader();if(!reader)throw Error();
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>5*1024*1024){await reader.cancel();return new Response("Foto maksimal 5 MiB.",{status:413});}chunks.push(part.value);}
  const {id}=await params;
  await uploadPhoto(session,id,Buffer.concat(chunks));
  return Response.json({ok:true});
 }catch(error){if(error instanceof ScannerError)return new Response(error.message,{status:error.status});return new Response("Foto gagal disimpan.",{status:400});}
}
export async function DELETE(_request:Request,{params}:{params:Promise<{id:string}>}){
 try{await checkOrigin();await deletePhoto(await sessionToken("customer"),(await params).id);return Response.json({ok:true});}catch{return new Response("Foto gagal dihapus.",{status:400});}
}
