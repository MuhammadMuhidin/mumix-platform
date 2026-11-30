export default function SectionNav({items}:{items:{id:string;label:string}[]}){
 return <nav className="section-nav" aria-label="Bagian halaman">{items.map(i=><a key={i.id} href={"#"+i.id}>{i.label}</a>)}</nav>;
}
