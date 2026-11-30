export const PAGE_SIZE=50;
export function pageNumber(value:unknown):number{
 if(typeof value!=="string"||!/^\d{1,6}$/.test(value))return 1;
 return Math.max(1,Number(value));
}
export function pageWindow(requested:number,count:number,size=PAGE_SIZE){
 const pages=Math.max(1,Math.ceil(count/size));
 const page=Math.min(pages,Math.max(1,requested));
 return {page,pages,skip:(page-1)*size,take:size,count};
}
