import {z} from "zod";
import {checkOrigin,requestIp,sessionToken} from "@/shared/page-auth";
import {createPublicOrder,createCashierOrder,editOrder,OrderRateLimited} from "@/modules/order/service";
const envelope=z.discriminatedUnion("mode",[
 z.object({mode:z.literal("QR"),slug:z.string(),token:z.string(),order:z.unknown()}),
 z.object({mode:z.literal("CASHIER"),tableId:z.uuid().nullable(),order:z.unknown()}),
 z.object({mode:z.literal("EDIT"),orderId:z.uuid(),version:z.number().int().positive(),order:z.unknown()}),
]);
export async function POST(request:Request){
 try{
  await checkOrigin();
  if(!request.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Format tidak valid."},{status:415});
  const reader=request.body?.getReader();
  if(!reader)throw Error();
  const decoder=new TextDecoder();let body="",bytes=0;
  for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>128000){await reader.cancel();return Response.json({error:"Pesanan terlalu besar."},{status:413});}body+=decoder.decode(part.value,{stream:true});}
  body+=decoder.decode();
  const input=envelope.parse(JSON.parse(body));
  if(input.mode==="QR")return Response.json(await createPublicOrder(input.slug,input.token,input.order,await requestIp()));
  if(input.mode==="CASHIER")return Response.json(await createCashierOrder(await sessionToken("customer"),input.tableId,input.order));
  await editOrder(await sessionToken("customer"),input.orderId,input.version,input.order);
  return Response.json({id:input.orderId});
 }catch(error){
  if(error instanceof OrderRateLimited)return Response.json({error:error.message},{status:429,headers:{"Retry-After":String(error.retryAfter),"Cache-Control":"no-store"}});
  return Response.json({error:"Pesanan tidak dapat disimpan. Periksa menu, harga, jam operasional, atau muat ulang halaman."},{status:409});
 }
}
