import Link from "next/link";
type Page={page:number;pages:number;count:number};
export default function Pagination({base,param,query,data}:{base:string;param:string;query:Record<string,string|undefined>;data:Page}){
 const url=(page:number)=>{const q=new URLSearchParams();for(const [k,v] of Object.entries(query))if(v)q.set(k,v);q.set(param,String(page));return base+"?"+q.toString();};
 return <nav className="summary pagination" aria-label={"Halaman "+param}><span className="muted small">{data.count.toLocaleString("id-ID")} data · Halaman {data.page} dari {data.pages}</span><div className="summary">{data.page>1?<Link href={url(data.page-1)}>Sebelumnya</Link>:null}{data.page<data.pages?<Link href={url(data.page+1)}>Berikutnya</Link>:null}</div></nav>;
}
