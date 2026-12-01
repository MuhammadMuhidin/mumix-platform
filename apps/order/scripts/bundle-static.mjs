import {cp,mkdir} from "node:fs/promises";
await mkdir(".next/standalone/.next",{recursive:true});
await cp(".next/static",".next/standalone/.next/static",{recursive:true});

// Required local demo assets must be present before a release can be built.
await cp("public",".next/standalone/public",{recursive:true});
const {stat}=await import("node:fs/promises");
for(const file of ["order-flow.mp4","order-flow.jpg"]){
 const info=await stat(".next/standalone/public/demo/"+file);
 if(!info.isFile()||info.size===0)throw Error("Aset demo Order tidak tersedia: "+file);
}
