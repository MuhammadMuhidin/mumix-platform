import PaginationControls from "./pagination-controls";
type Page={page:number;pages:number;count:number};
export default function Pagination({base,param,query,data}:{base:string;param:string;query:Record<string,string|undefined>;data:Page}){
 const url=(page:number)=>{const q=new URLSearchParams();for(const [k,v] of Object.entries(query))if(v)q.set(k,v);q.set(param,String(page));return base+"?"+q.toString();};
 return <PaginationControls label={"Halaman "+param} page={data.page} pages={data.pages} countText={data.count.toLocaleString("id-ID")+" data"} previousHref={data.page>1?url(data.page-1):undefined} nextHref={data.page<data.pages?url(data.page+1):undefined}/>;
}
