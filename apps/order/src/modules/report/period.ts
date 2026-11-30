export function shiftDate(date:string,days:number){
 const value=new Date(date+"T00:00:00Z");value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);
}
export function previousPeriod(from:string,to:string){
 const count=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
 if(!Number.isFinite(count)||count<1||count>366)throw new RangeError("Invalid date range");
 return {from:shiftDate(from,-count),to:shiftDate(from,-1)};
}

// The input is the outlet-local calendar date, not the server clock.
export function monthEnd(date:string){
 const value=new Date(date+"T00:00:00Z");
 value.setUTCMonth(value.getUTCMonth()+1,0);
 return value.toISOString().slice(0,10);
}
// Compare only elapsed calendar days; keep the selected reporting range intact.
export function elapsedComparison(from:string,to:string,today:string){
 const through=to<today?to:today;
 if(from>through)return null;
 return previousPeriod(from,through);
}

export function reportPresets(defaults:{from:string;to:string}){
 const yesterday=shiftDate(defaults.to,-1);
 return [
  {id:"today",label:"Hari ini",from:defaults.to,to:defaults.to},
  {id:"yesterday",label:"Kemarin",from:yesterday,to:yesterday},
  {id:"last7days",label:"7 hari terakhir",from:shiftDate(defaults.to,-6),to:defaults.to},
  {id:"thismonth",label:"Bulan ini",from:defaults.from,to:monthEnd(defaults.to)}
 ] as const;
}
// Selection is an identity, not a comparison of potentially identical date ranges.
export function resolveReportPeriod(defaults:{from:string;to:string},raw:{period?:string;from?:string;to?:string}){
 const presets=reportPresets(defaults);
 const selected=presets.find(p=>p.id===raw.period);
 if(selected)return {period:selected.id,from:selected.from,to:selected.to};
 if(raw.period===undefined&&raw.from===undefined&&raw.to===undefined){
  return {period:"thismonth" as const,from:defaults.from,to:monthEnd(defaults.to)};
 }
 return {period:"custom" as const,from:raw.from??defaults.from,to:raw.to??defaults.to};
}
