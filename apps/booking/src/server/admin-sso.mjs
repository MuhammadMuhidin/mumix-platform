import * as oidc from 'openid-client';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {createHmac,timingSafeEqual} from 'node:crypto';

const issuer='https://auth.mumix.biz.id/realms/mumix-admin';
const clientId='mumix-booking';
const callbackPath='/api/admin/sso/callback';
const productRole='booking-admin';
export const flowCookie='__Host-mumix-booking-sso-flow';
export const flowOptions={httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:300};
export function ssoRequired(){return ![undefined,'0'].includes(process.env.ADMIN_SSO_ENABLED);}
function settings(){
 if(process.env.ADMIN_SSO_ENABLED!=='1')throw new Error('SSO unavailable');
 const secret=process.env.ADMIN_SSO_CLIENT_SECRET,key=process.env.ADMIN_SSO_STATE_KEY;
 if(!/^[A-Za-z0-9_-]{32,256}$/.test(secret??'')||! /^[a-f0-9]{64}$/.test(key??''))throw new Error('SSO configuration invalid');
 if(secret===key)throw new Error('SSO credentials must be distinct');
 const origin=new URL(process.env.APP_ORIGIN);
 if(origin.protocol!=='https:'||origin.origin!=='https://booking.mumix.biz.id')throw new Error('SSO origin invalid');
 return {secret,key,callback:new URL(callbackPath,origin),origin:origin.origin};
}
async function config(){
 const {secret}=settings();
 return oidc.discovery(new URL(issuer),clientId,{client_secret:secret,id_token_signed_response_alg:'RS256'},oidc.ClientSecretBasic(secret),{timeout:5,execute:[oidc.enableNonRepudiationChecks]});
}
const mac=(value,key)=>createHmac('sha256',Buffer.from(key,'hex')).update(value).digest();
function seal(value,key){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+mac(body,key).toString('base64url');}
function unseal(value,key){
 if(typeof value!=='string'||value.length>2048)throw new Error('Missing login transaction');
 const parts=value.split('.');if(parts.length!==2||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))throw new Error('Invalid login transaction');
 const signature=Buffer.from(parts[1],'base64url'),expected=mac(parts[0],key);
 if(signature.length!==expected.length||!timingSafeEqual(signature,expected))throw new Error('Invalid login transaction');
 const f=JSON.parse(Buffer.from(parts[0],'base64url').toString());
 if(!Number.isSafeInteger(f.iat)||Date.now()-f.iat>300000||f.iat>Date.now()+5000||![f.state,f.nonce,f.verifier].every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(v)))throw new Error('Expired login transaction');
 return f;
}
export async function begin(fresh=false){
 const s=settings(),c=await config(),verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState(),nonce=oidc.randomNonce();
 const url=oidc.buildAuthorizationUrl(c,{redirect_uri:s.callback.href,scope:'openid',...(fresh?{prompt:'login'}:{}),code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce});
 return {url,transaction:seal({verifier,state,nonce,iat:Date.now()},s.key)};
}
export async function finish(requestUrl,cookie){
 const s=settings(),f=unseal(cookie,s.key),url=new URL(s.callback);url.search=new URL(requestUrl).search;
 const tokens=await oidc.authorizationCodeGrant(await config(),url,{pkceCodeVerifier:f.verifier,expectedState:f.state,expectedNonce:f.nonce,idTokenExpected:true});
 return identityClaims(tokens.claims());
}
// This is called ONLY with claims already validated by openid-client.
export function identityClaims(claims){
 if(!claims||claims.iss!==issuer||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255||typeof claims.sid!=='string'||!claims.sid||claims.sid.length>255||!Array.isArray(claims.mumix_roles)||!claims.mumix_roles.includes(productRole))throw new Error('Admin identity denied');
 const audience=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!audience.includes(clientId)||(claims.azp!==undefined&&claims.azp!==clientId)||(audience.length>1&&claims.azp!==clientId))throw new Error('Admin audience denied');
 const methods=claims.amr;
 if(!Array.isArray(methods)||!methods.includes('pwd')||!(methods.includes('otp')||methods.includes('recovery_code')))throw new Error('Admin MFA required');
 return {issuer,subject:claims.sub,sid:claims.sid};
}
const jwks=createRemoteJWKSet(new URL(issuer+'/protocol/openid-connect/certs'),{timeoutDuration:5000});
export async function logoutClaims(token){
 settings();
 if(typeof token!=='string'||token.length>16384)throw new Error('Invalid logout');
 const {payload}=await jwtVerify(token,jwks,{issuer,audience:clientId,algorithms:['RS256'],maxTokenAge:'5 minutes',clockTolerance:5,requiredClaims:['iat','jti','sid']});
 if('nonce' in payload||!payload.events||!Object.hasOwn(payload.events,'http://schemas.openid.net/event/backchannel-logout')||typeof payload.sid!=='string'||!payload.sid||payload.sid.length>255)throw new Error('Invalid logout');
 return payload.sid;
}
export function endSessionUrl(){const {origin}=settings();const url=new URL(issuer+'/protocol/openid-connect/logout');url.searchParams.set('client_id',clientId);url.searchParams.set('post_logout_redirect_uri',origin+'/login');return url.href;}
export function accountUrl(){settings();return issuer+'/account/';}
