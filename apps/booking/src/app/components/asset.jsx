import Image from 'next/image';
export default function Asset({src,label,width=320,height=180}){return <Image unoptimized src={src} alt={label} width={width} height={height} style={{maxWidth:'100%',height:'auto',objectFit:'cover',borderRadius:10}}/>;}
