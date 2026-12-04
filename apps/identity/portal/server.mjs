import http from 'node:http';
import {createHmac,timingSafeEqual} from 'node:crypto';
import * as oidc from 'openid-client';
import {permittedProducts} from './policy.mjs';
const origin='https://auth.mumix.biz.id',issuer=origin+'/realms/mumix-admin',callback=origin+'/portal/callback',clientId='mumix-portal',cookie='__Secure-mumix-portal-flow';
const secret=process.env.PORTAL_CLIENT_SECRET??'',key=process.env.PORTAL_STATE_KEY??'';
if(!/^[A-Za-z0-9_-]{32,256}$/.test(secret)||! /^[a-f0-9]{64}$/.test(key)||secret===key)throw new Error('Invalid portal settings');
const mac=body=>createHmac('sha256',Buffer.from(key,'hex')).update(body).digest();
const seal=flow=>{const body=Buffer.from(JSON.stringify(flow)).toString('base64url');return body+'.'+mac(body).toString('base64url')};
function unseal(value){
 if(typeof value!=='string'||value.length>2048)throw Error('Invalid flow');
 const parts=value.split('.');if(parts.length!==2||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))throw Error('Invalid flow');
 const sig=Buffer.from(parts[1],'base64url'),expected=mac(parts[0]);if(sig.length!==expected.length||!timingSafeEqual(sig,expected))throw Error('Invalid flow');
 const f=JSON.parse(Buffer.from(parts[0],'base64url').toString());if(!Number.isSafeInteger(f.iat)||Date.now()-f.iat>300000||f.iat>Date.now()+5000||![f.verifier,f.state,f.nonce].every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(x)))throw Error('Expired flow');return f;
}
const cookieValue=(value,maxAge)=>cookie+'='+value+'; Path=/portal; HttpOnly; Secure; SameSite=Lax; Max-Age='+maxAge;
const config=()=>oidc.discovery(new URL(issuer),clientId,{client_secret:secret,id_token_signed_response_alg:'RS256'},oidc.ClientSecretBasic(secret),{timeout:5,execute:[oidc.enableNonRepudiationChecks]});
const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
function send(res,status,body,extra={}){res.writeHead(status,{...headers,'Content-Type':'text/html; charset=utf-8',...extra});res.end(body)}
function page(products){return '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MUMIX Admin</title><style>body{margin:0;background:#f6f7fa;color:#172033;font:16px system-ui}main{max-width:560px;margin:8vh auto;padding:24px}h1{font-size:26px}p{color:#4b5563}nav{display:grid;gap:12px;margin:24px 0}a{display:block;padding:16px;background:white;border:1px solid #cbd5e1;border-radius:12px;color:#172033;text-decoration:none;font-weight:600}a:focus-visible{outline:3px solid #2563eb}footer a{background:transparent;border:0;padding:10px 0}</style><main><h1>MUMIX Admin</h1><p>Pilih produk yang dapat Anda kelola.</p><nav>'+products.map(p=>'<a href="'+p.url+'">'+p.name+'</a>').join('')+(products.length?'':'<p>Belum ada akses produk. Hubungi operator platform.</p>')+'</nav><footer><a href="'+issuer+'/account/">Keamanan akun</a><a href="'+issuer+'/protocol/openid-connect/logout?client_id='+clientId+'&amp;post_logout_redirect_uri='+encodeURIComponent(origin+'/portal')+'">Keluar</a></footer></main></html>'}
let active=0;
http.createServer({maxHeaderSize:16384,requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
 if(req.method!=='GET')return send(res,405,'Metode tidak tersedia');
 const url=new URL(req.url,origin);if(url.origin!==origin)return send(res,400,'Permintaan tidak valid');
 if(url.pathname==='/portal/health')return send(res,200,'OK');
 if(!['/portal','/portal/','/portal/callback'].includes(url.pathname))return send(res,404,'Tidak ditemukan');
 if(active>=16)return send(res,503,'Coba lagi');active++;
 try{
  if(url.pathname!=='/portal/callback'){
   const c=await config(),verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState(),nonce=oidc.randomNonce();
   const authorization=oidc.buildAuthorizationUrl(c,{redirect_uri:callback,scope:'openid',state,nonce,...(url.searchParams.get('fresh')==='1'?{prompt:'login'}:{}),code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});
   return send(res,303,'',{Location:authorization.href,'Set-Cookie':cookieValue(seal({verifier,state,nonce,iat:Date.now()}),300)});
  }
  const values=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookie+'='));if(values.length!==1)throw Error('Missing flow');
  const flow=unseal(values[0].slice(cookie.length+1));const actual=new URL(callback);actual.search=url.search;
  const tokens=await oidc.authorizationCodeGrant(await config(),actual,{pkceCodeVerifier:flow.verifier,expectedState:flow.state,expectedNonce:flow.nonce,idTokenExpected:true});
  return send(res,200,page(permittedProducts(tokens.claims())),{'Set-Cookie':cookieValue('',0)});
 }catch{return send(res,401,'<!doctype html><html lang="id"><meta charset="utf-8"><title>Masuk admin</title><p>Masuk admin ditolak. Setelah mendaftarkan TOTP, masuk kembali dengan kode baru.</p><a href="/portal?fresh=1">Masuk kembali</a>',{'Set-Cookie':cookieValue('',0)});}finally{active--;}
}).listen(3000,'0.0.0.0');
