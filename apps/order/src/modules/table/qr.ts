// QR Code Model 2, version 10-L, byte mode, mask 0. Supports ASCII URL payloads up to 271 bytes.
const size=57;
function multiply(a:number,b:number){let p=0;for(let i=0;i<8;i++){if(b&1)p^=a;b>>>=1;a=(a<<1)^((a&128)?0x11d:0);}return p;}
function parity(data:number[],length:number){
 let generator=[1];let root=1;
 for(let i=0;i<length;i++){const next=new Array<number>(generator.length+1).fill(0);for(let j=0;j<generator.length;j++){next[j]^=generator[j];next[j+1]^=multiply(generator[j],root);}generator=next;root=multiply(root,2);}
 const result=[...data,...new Array<number>(length).fill(0)];
 for(let i=0;i<data.length;i++){const factor=result[i];for(let j=0;j<generator.length;j++)result[i+j]^=multiply(generator[j],factor);}
 return result.slice(data.length);
}
function codewords(value:string){
 const bytes=Array.from(new TextEncoder().encode(value));if(bytes.length>271||bytes.some(b=>b>127))throw new RangeError('QR URL too long or non-ASCII');
 const bits:number[]=[];function add(n:number,count:number){for(let i=count-1;i>=0;i--)bits.push((n>>>i)&1);}
 add(4,4);add(bytes.length,16);for(const b of bytes)add(b,8);add(0,Math.min(4,2192-bits.length));while(bits.length%8)add(0,1);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((n,b)=>(n<<1)|b,0));for(let pad=0;data.length<274;pad++)data.push(pad%2===0?236:17);
 const blocks:number[][]=[];let offset=0;for(const len of [68,68,69,69]){blocks.push(data.slice(offset,offset+len));offset+=len;}
 const ecc=blocks.map(b=>parity(b,18));const out:number[]=[];for(let i=0;i<69;i++)for(const b of blocks)if(i<b.length)out.push(b[i]);for(let i=0;i<18;i++)for(const b of ecc)out.push(b[i]);return out;
}
export function qrMatrix(value:string):boolean[][]{
 const m=Array.from({length:size},()=>Array<boolean>(size).fill(false)),f=Array.from({length:size},()=>Array<boolean>(size).fill(false));
 function set(x:number,y:number,dark:boolean){if(x<0||x>=size||y<0||y>=size)return;m[y][x]=dark;f[y][x]=true;}
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [x,y] of [[3,3],[size-4,3],[3,size-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(x+dx,y+dy,d!==2&&d!==4);}
 for(const y of [6,28,50])for(const x of [6,28,50]){if((x===6&&(y===6||y===50))||(x===50&&y===6))continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
 let rem=10;for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1f25);const ver=(10<<12)|rem;
 for(let i=0;i<18;i++){const a=size-11+i%3,b=Math.floor(i/3),bit=Boolean((ver>>>i)&1);set(a,b,bit);set(b,a,bit);}
 rem=8;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const format=((8<<10)|rem)^0x5412;const bit=(i:number)=>Boolean((format>>>i)&1);
 for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
 for(let i=0;i<8;i++)set(size-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,size-15+i,bit(i));set(8,size-8,true);
 const words=codewords(value);let index=0;
 for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++){const y=((right+1)&2)===0?size-1-vert:vert;for(let j=0;j<2;j++){const x=right-j;if(f[y][x])continue;const dark=index<words.length*8&&Boolean((words[index>>>3]>>>(7-(index&7)))&1);m[y][x]=dark!==((x+y)%2===0);index++;}}}
 if(index!==words.length*8)throw Error('QR module count mismatch');return m;
}
export function qrSvg(value:string){const matrix=qrMatrix(value);const path=matrix.flatMap((row,y)=>row.flatMap((dark,x)=>dark?[`M${x+4} ${y+4}h1v1h-1z`]:[])).join('');return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 65 65" shape-rendering="crispEdges"><rect width="65" height="65" fill="white"/><path fill="black" d="${path}"/></svg>`;}
