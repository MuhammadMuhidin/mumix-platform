export const HISTORY_PAGE_SIZE=20;
export function resolveHistoryDate(value:unknown,today:string,yesterday:string):string{
 if(value==="yesterday")return yesterday;
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<"0001-01-01"||value>today)return today;
 const parsed=new Date(value+"T00:00:00Z");
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value?value:today;
}
