// QR Code Model 2, version 5-L, byte mode, fixed mask 0. One RS block: 108 data + 26 parity.
const SIZE=37,DATA=108,PARITY=26;
function mul(a,b){let z=0;for(let i=0;i<8;i++){if(b&1)z^=a;b>>>=1;a=(a<<1)^((a&128)?285:0);}return z;}
function parity(data){let g=[1],root=1;for(let i=0;i<PARITY;i++){const n=Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){n[j]^=g[j];n[j+1]^=mul(g[j],root);}g=n;root=mul(root,2);}
 const rem=Array(PARITY).fill(0);for(const b of data){const lead=b^rem.shift();rem.push(0);for(let i=0;i<PARITY;i++)rem[i]^=mul(g[i+1],lead);}return rem;}
export function qrMatrix(text){
 const bytes=new TextEncoder().encode(text);if(bytes.length>106)throw Error('QR content too long');
 const bits=[],append=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push(v>>>i&1);};append(4,4);append(bytes.length,8);for(const b of bytes)append(b,8);
 append(0,Math.min(4,DATA*8-bits.length));while(bits.length%8)bits.push(0);const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((n,b)=>n*2+b,0));for(let i=0;data.length<DATA;i++)data.push(i%2?17:236);
 const stream=[...data,...parity(data)].flatMap(b=>Array.from({length:8},(_,i)=>b>>>(7-i)&1));
 const mat=Array.from({length:SIZE},()=>Array(SIZE).fill(null));const set=(x,y,b)=>{if(x>=0&&y>=0&&x<SIZE&&y<SIZE)mat[y][x]=Number(b);};
 for(let i=0;i<SIZE;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[SIZE-4,3],[3,SIZE-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==2&&d!==4);}
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(30+dx,30+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
 // Format bits for L/mask 0: BCH-coded 0x77c4.
 const f=0x77c4,bit=i=>f>>>i&1;
 for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
 for(let i=0;i<8;i++)set(SIZE-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,SIZE-15+i,bit(i));set(8,SIZE-8,1);
 let cursor=0,up=true;for(let right=SIZE-1;right>=1;right-=2){if(right===6)right=5;for(let i=0;i<SIZE;i++){const y=up?SIZE-1-i:i;for(let dx=0;dx<2;dx++){const x=right-dx;if(mat[y][x]===null)mat[y][x]=(stream[cursor++]??0)^((x+y)%2===0?1:0);}}up=!up;}
 return mat;
}
