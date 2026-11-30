export function shiftDate(date:string,days:number){
 const value=new Date(date+"T00:00:00Z");value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);
}
export function previousPeriod(from:string,to:string){
 const count=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
 if(!Number.isFinite(count)||count<1||count>366)throw new RangeError("Invalid date range");
 return {from:shiftDate(from,-count),to:shiftDate(from,-1)};
}
