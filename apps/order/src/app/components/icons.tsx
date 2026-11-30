import type {ReactNode} from "react";
export type IconName="grid"|"orders"|"menu"|"chart"|"users"|"logout"|"arrow"|"qr"|"check"|"clock"|"bag"|"search"|"card"|"shield"|"coffee"|"plus"|"minus"|"lock"|"print";
const paths:Record<IconName,ReactNode>={
grid:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
orders:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>,
menu:<path d="M4 6h16M4 12h16M4 18h16"/>,chart:<path d="M3 3v18h18M7 16v-4m5 4V7m5 9v-7"/>,
users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/></>,
logout:<path d="M10 4H5v16h5m4-12 4 4-4 4m-6-4h10"/>,arrow:<path d="M5 12h14m-6-6 6 6-6 6"/>,
qr:<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4"/>,check:<path d="m5 12 4 4L19 6"/>,
clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,bag:<path d="M4 8h16l-1 13H5L4 8zm4 0V6a4 4 0 0 1 8 0v2"/>,
search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
card:<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/></>,
shield:<><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/></>,
coffee:<path d="M3 7h14v7a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 8h2a3 3 0 0 1 0 6h-2M2 22h18M7 2v2m5-2v2"/>,
plus:<path d="M12 5v14M5 12h14"/>,minus:<path d="M5 12h14"/>,
lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></>,
print:<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6z"/>
};
export function Icon({name,size=20}:{name:IconName;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;}
