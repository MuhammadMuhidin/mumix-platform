// Pure business rules. The server supplies catalog snapshots, actual payment totals and time.
const MAX=1_000_000_000_000;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fail=code=>{throw new Error(code);};
export function quote(lines,receivedAt){
 if(!integer(receivedAt,0,8_640_000_000_000_000)||!Array.isArray(lines)||!lines.length||lines.length>100)fail('INVALID_ORDER');
 let total=0n,minutes=0;
 const snapshots=lines.map(({service,quantity})=>{
  if(!service||service.active!==true||typeof service.id!=='string'||!service.id||!['kg','piece'].includes(service.unit)||!integer(service.price,0,MAX)||!integer(service.durationMinutes,1,43200)||!integer(quantity,1,service.unit==='kg'?1_000_000:1000))fail('INVALID_SERVICE');
  // kg quantities are whole grams; piece quantities are whole items.
  const amount=service.unit==='kg'?(BigInt(service.price)*BigInt(quantity)+500n)/1000n:BigInt(service.price)*BigInt(quantity);
  total+=amount;minutes=Math.max(minutes,service.durationMinutes);
  if(total>BigInt(MAX))fail('PRICE_LIMIT');
  return {serviceId:service.id,unit:service.unit,unitPrice:service.price,quantity,durationMinutes:service.durationMinutes,amount:Number(amount)};
 });
 const dueAt=receivedAt+minutes*60000;
 if(!integer(dueAt,0,8_640_000_000_000_000))fail('INVALID_ORDER');
 return {lines:snapshots,total:Number(total),dueAt};
}
const next={received:'processing',processing:'ready',ready:'collected'};
export function outstanding(total,received){
 if(!integer(total,0,MAX)||!integer(received,0,total))fail('INVALID_PAYMENT');
 return total-received;
}
export function payment(total,received,amount){
 const remaining=outstanding(total,received);
 if(!integer(amount,1,remaining))fail('INVALID_PAYMENT');
 return {received:received+amount,remaining:remaining-amount};
}
export function assertTransition(from,to,total,received){
 const remaining=outstanding(total,received);
 if(!Object.hasOwn(next,from)||next[from]!==to)fail('INVALID_TRANSITION');
 if(to==='collected'&&remaining!==0)fail('UNPAID_ORDER');
}
