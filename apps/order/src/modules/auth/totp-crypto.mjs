import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes,timingSafeEqual} from 'node:crypto';

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS=30;
export function encodeBase32(bytes){
 let output='',value=0,bits=0;
 for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){bits-=5;output+=alphabet[(value>>>bits)&31];}}
 if(bits)output+=alphabet[(value<<(5-bits))&31];
 return output;
}
export function newSecret(){return randomBytes(20);}
export function codeAt(secret,counter){
 if(!Buffer.isBuffer(secret)||secret.length<20||!Number.isSafeInteger(counter)||counter<0)throw new Error('Invalid TOTP input');
 const message=Buffer.alloc(8);message.writeBigUInt64BE(BigInt(counter));
 const hash=createHmac('sha1',secret).update(message).digest();
 const offset=hash[hash.length-1]&15;
 return ((hash.readUInt32BE(offset)&0x7fffffff)%1000000).toString().padStart(6,'0');
}
// The caller MUST consume the returned counter atomically under an account lock.
export function matchingCounter(secret,code,now=Date.now(),last=-1){
 if(typeof code!=='string'||!/^[0-9]{6}$/.test(code)||!Number.isSafeInteger(last))return null;
 const center=Math.floor(now/(STEP_SECONDS*1000));
 let found=null;
 for(const counter of [center-1,center,center+1]){
  if(counter<0)continue;
  const equal=timingSafeEqual(Buffer.from(code),Buffer.from(codeAt(secret,counter)));
  if(equal&&counter>last)found=counter;
 }
 return found;
}
function key(master,product){
 if(typeof master!=='string'||master.length<43)throw new Error('TOTP encryption key unavailable');
 return Buffer.from(hkdfSync('sha256',Buffer.from(master),Buffer.from('mumix-totp-v1'),Buffer.from(product),32));
}
export function sealSecret(secret,master,product,accountId){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(master,product),iv,{authTagLength:16});
 cipher.setAAD(Buffer.from(product+':'+accountId+':totp:v1'));
 const encrypted=Buffer.concat([cipher.update(secret),cipher.final()]);
 return ['v1',iv.toString('base64url'),encrypted.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
}
export function openSecret(value,master,product,accountId){
 const fields=typeof value==='string'?value.split('.'):[];
 if(fields.length!==4||fields[0]!=='v1')throw new Error('Invalid encrypted TOTP secret');
 const [iv,encrypted,tag]=fields.slice(1).map(x=>Buffer.from(x,'base64url'));
 if(iv.length!==12||encrypted.length!==20||tag.length!==16)throw new Error('Invalid encrypted TOTP secret');
 const decipher=createDecipheriv('aes-256-gcm',key(master,product),iv,{authTagLength:16});
 decipher.setAAD(Buffer.from(product+':'+accountId+':totp:v1'));decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(encrypted),decipher.final()]);
}
export function newRecoveryCodes(){return Array.from({length:10},()=>randomBytes(16).toString('hex'));}
export function recoveryDigest(code,master,product,accountId){
 if(typeof code!=='string'||!/^[0-9a-f]{32}$/i.test(code))return null;
 return createHmac('sha256',key(master,product+':recovery')).update(accountId+':'+code.toLowerCase()).digest('hex');
}
export function enrollmentUri(secret,issuer,username){
 return 'otpauth://totp/'+encodeURIComponent(issuer+':'+username)+'?'+new URLSearchParams({secret:encodeBase32(secret),issuer,algorithm:'SHA1',digits:'6',period:'30'});
}

// Version 5-L QR capacity is 106 bytes; use a short stable account identifier and standard defaults.
export function compactEnrollmentUri(secret,issuer,accountId){
 return 'otpauth://totp/'+encodeURIComponent(issuer)+':'+encodeURIComponent(accountId.slice(0,8))+'?secret='+encodeBase32(secret)+'&issuer='+encodeURIComponent(issuer);
}
