// Calendar periods are anchored to the original lease date, using exclusive end dates.
const MAX=1_000_000_000_000;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fail=code=>{throw new Error(code);};
function date(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'2000-01-01'||v>'9999-12-31')fail('INVALID_DATE');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('INVALID_DATE');
 return d;
}
export function periodDate(start,cycle,index){
 const d=date(start);
 if(!['monthly','yearly'].includes(cycle)||!integer(index,0,1200))fail('INVALID_PERIOD');
 const month=d.getUTCFullYear()*12+d.getUTCMonth()+index*(cycle==='yearly'?12:1);
 const year=Math.floor(month/12),m=month%12;
 if(year>9999)fail('INVALID_PERIOD');
 const last=new Date(Date.UTC(year,m+1,0)).getUTCDate();
 return new Date(Date.UTC(year,m,Math.min(d.getUTCDate(),last))).toISOString().slice(0,10);
}
export function rentPeriods({start,end,cycle,rent},through){
 date(start);if(end!==null){date(end);if(end<=start)fail('INVALID_LEASE');}date(through);
 if(!integer(rent,1,MAX))fail('INVALID_RENT');
 const periods=[];
 for(let i=0;i<=1200;i++){
  const dueOn=periodDate(start,cycle,i);
  if(dueOn>through||(end!==null&&dueOn>=end))return periods;
  const next=periodDate(start,cycle,i+1);
  if(end!==null&&end<next)fail('PARTIAL_PERIOD_REQUIRES_REVIEW');
  periods.push({period:i,dueOn,endsOn:next,amount:rent});
 }
 return fail('PERIOD_LIMIT');
}
export function overlaps(a,b){
 for(const v of [a,b]){date(v.start);if(v.end!==null){date(v.end);if(v.end<=v.start)fail('INVALID_LEASE');}}
 return (a.end===null||b.start<a.end)&&(b.end===null||a.start<b.end);
}
export function invoiceTotal(rent,charges){
 if(!integer(rent,0,MAX)||!Array.isArray(charges)||charges.length>100||charges.some(c=>!c||!['electricity','water','other'].includes(c.kind)||!integer(c.amount,1,MAX)))fail('INVALID_CHARGE');
 const total=BigInt(rent)+charges.reduce((sum,c)=>sum+BigInt(c.amount),0n);
 if(total<1n||total>BigInt(MAX))fail('INVALID_CHARGE');
 return Number(total);
}
export function balance(total,paid){
 if(!integer(total,0,MAX)||!integer(paid,0,total))fail('INVALID_PAYMENT');
 return total-paid;
}
export function applyPayment(total,paid,amount){
 if(!integer(amount,1,balance(total,paid)))fail('INVALID_PAYMENT');
 return {paid:paid+amount,remaining:total-paid-amount};
}
export function depositBalance(received,returned){
 if(!integer(received,0,MAX)||!integer(returned,0,received))fail('INVALID_DEPOSIT');
 return received-returned;
}

// IDs are resolved inside the authenticated tenant transaction, never accepted as proof of ownership.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function leaseOccupants(ids,responsibleId){
 if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>typeof id!=='string'||!uuid.test(id))||new Set(ids).size!==ids.length||!ids.includes(responsibleId))fail('INVALID_OCCUPANTS');
 return {occupantIds:[...ids].sort(),responsibleId};
}
