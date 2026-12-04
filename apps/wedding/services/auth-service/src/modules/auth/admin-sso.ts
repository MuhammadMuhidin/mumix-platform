import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
const issuer = 'https://auth.mumix.biz.id/realms/mumix-admin';
const origin = 'https://wedding.mumix.biz.id';
const clientId = 'mumix-wedding';
const callback = origin + '/api/admin/sso/callback';
const transactionSchema = z.object({verifier:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),state:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),nonce:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),iat:z.number().int()}).strict();
export function ssoRequired(){return ![undefined,'0'].includes(process.env.ADMIN_SSO_ENABLED);}
function settings(){
  if (process.env.ADMIN_SSO_ENABLED !== '1') throw new Error('SSO unavailable');
  const secret = z.string().regex(/^[A-Za-z0-9_-]{32,256}$/).parse(process.env.ADMIN_SSO_CLIENT_SECRET);
  const key = z.string().regex(/^[a-f0-9]{64}$/).parse(process.env.ADMIN_SSO_STATE_KEY);
  if (secret === key) throw new Error('SSO credentials must be distinct');
  return { secret, key };
}
async function client(){
  const {secret}=settings(), oidc=await import('openid-client');
  const config=await oidc.discovery(new URL(issuer),clientId,{client_secret:secret,id_token_signed_response_alg:'RS256'},oidc.ClientSecretBasic(secret),{timeout:5,execute:[oidc.enableNonRepudiationChecks]});
  return {oidc,config};
}
function mac(body:string,key:string){return createHmac('sha256',Buffer.from(key,'hex')).update(body).digest();}
export async function begin(fresh = false){
  const {key}=settings(),{oidc,config}=await client();
  const verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState(),nonce=oidc.randomNonce();
  const url=oidc.buildAuthorizationUrl(config,{redirect_uri:callback,scope:'openid',...(fresh?{prompt:'login'}:{}),code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce});
  const body=Buffer.from(JSON.stringify({verifier,state,nonce,iat:Date.now()})).toString('base64url');
  return {url:url.href,transaction:body+'.'+mac(body,key).toString('base64url')};
}
export async function finish(requestUrl:string,transaction:string){
  const {key}=settings();
  if(transaction.length>2048)throw new Error('Invalid transaction');
  const parts=transaction.split('.');
  if(parts.length!==2||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))throw new Error('Invalid transaction');
  const signature=Buffer.from(parts[1],'base64url'),expected=mac(parts[0],key);
  if(signature.length!==expected.length||!timingSafeEqual(signature,expected))throw new Error('Invalid transaction');
  const flow=transactionSchema.parse(JSON.parse(Buffer.from(parts[0],'base64url').toString()));
  if(Date.now()-flow.iat>300000||flow.iat>Date.now()+5000)throw new Error('Expired transaction');
  const url=new URL(callback);url.search=new URL(requestUrl).search;
  const {oidc,config}=await client();
  const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:flow.verifier,expectedState:flow.state,expectedNonce:flow.nonce,idTokenExpected:true});
  return identityClaims(tokens.claims());
}
export function identityClaims(claims:unknown){
  const c=z.object({iss:z.literal(issuer),sub:z.string().min(1).max(255),sid:z.string().min(1).max(255),mumix_roles:z.array(z.string()),aud:z.union([z.string(),z.array(z.string())]),azp:z.string().optional(),amr:z.array(z.string())}).parse(claims);
  if(!c.mumix_roles.includes('wedding-admin'))throw new Error('Admin identity denied');
  const audience = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!audience.includes(clientId) || (c.azp !== undefined && c.azp !== clientId)
      || (audience.length > 1 && c.azp !== clientId)) throw new Error('Admin audience denied');
  if (!c.amr.includes('pwd') || !(c.amr.includes('otp') || c.amr.includes('recovery_code'))) throw new Error('Admin MFA required');
  return {issuer,subject:c.sub,sid:c.sid};
}
export async function logoutClaims(token:string){
  settings();if(token.length>16384)throw new Error('Invalid logout');
  const {createRemoteJWKSet,jwtVerify}=await import('jose');
  const {payload}=await jwtVerify(token,createRemoteJWKSet(new URL(issuer+'/protocol/openid-connect/certs'),{timeoutDuration:5000}),{issuer,audience:clientId,algorithms:['RS256'],maxTokenAge:'5 minutes',clockTolerance:5,requiredClaims:['iat','jti','sid']});
  const claims=z.object({sid:z.string().min(1).max(255),events:z.record(z.string(),z.unknown())}).parse(payload);
  if('nonce' in payload||!Object.hasOwn(claims.events,'http://schemas.openid.net/event/backchannel-logout'))throw new Error('Invalid logout');
  return claims.sid;
}
