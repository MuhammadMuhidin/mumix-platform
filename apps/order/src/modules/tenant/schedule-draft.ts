export type DaySchedule={mode:"closed"|"full"|"custom";open:number;close:number};
export const closedSchedule:DaySchedule={mode:"closed",open:540,close:1260};
export function sameSchedule(a:DaySchedule,b:DaySchedule){
 return a.mode===b.mode&&(a.mode==="closed"||(a.open===b.open&&a.close===b.close));
}
export function validSchedule(value:DaySchedule){
 return Number.isInteger(value.open)&&value.open>=0&&value.open<1440&&Number.isInteger(value.close)&&value.close>=0&&value.close<=1440&&(value.mode!=="custom"||value.open!==value.close);
}
export function fromHours(row?:{open_minute:number;close_minute:number;all_day:boolean}):DaySchedule{
 return row?{mode:row.all_day?"full":"custom",open:row.open_minute,close:row.close_minute}:{...closedSchedule};
}
