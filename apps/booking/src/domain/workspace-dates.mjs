const offsets={'Asia/Jakarta':'+07:00','Asia/Pontianak':'+07:00','Asia/Makassar':'+08:00','Asia/Jayapura':'+09:00'};
export function calendarWeek(anchor){
 const start=new Date(anchor+'T00:00:00Z');
 start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7));
 return Array.from({length:7},(_,i)=>new Date(+start+i*86400000).toISOString().slice(0,10));
}
export function overlapsDay(start,end,day,zone){
 const boundary=Date.parse(day+'T00:00:00'+offsets[zone]);
 return Date.parse(start)<boundary+86400000&&Date.parse(end)>boundary;
}
