export default function AssetThumb({id,label}){
 // Owner-scoped image endpoint; never expose private object keys.
 // eslint-disable-next-line @next/next/no-img-element
 return <img src={'/api/assets?owner=1&id='+encodeURIComponent(id)} alt={label} loading="lazy"/>;
}
