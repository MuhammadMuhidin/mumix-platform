import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { request } from 'node:https';
import { test } from 'node:test';
import * as oidc from 'openid-client';
import { chromium } from 'playwright';
import { totp } from './test-totp.mjs';
import { permittedProducts } from './policy.mjs';

const origin='https://auth.mumix.biz.id', host=new URL(origin).hostname;
const issuer=origin+'/realms/mumix-admin', callback=origin+'/portal/callback';

test('verify exact subject and signed MFA claims before binding', {timeout:90_000}, async t=>{
  assert.equal(process.env.IDENTITY_TEST_ONLY,'disposable');
  const port=Number(process.env.IDENTITY_TEST_PROXY_PORT);
  assert(Number.isInteger(port)&&port>1024&&port<=65535);
  const fixture=process.env.IDENTITY_TEST_PRODUCT_FIXTURE, journal=process.env.IDENTITY_STAGE_JOURNAL;
  for(const path of [fixture,journal])assert.equal(statSync(path).mode&0o777,0o600);
  const {admin}=JSON.parse(readFileSync(fixture,'utf8'));
  const {subject,clients}=JSON.parse(readFileSync(journal,'utf8'));
  const ca=readFileSync(process.env.IDENTITY_TEST_CA);
  const localFetch=(input,options={})=>{
    const url=new URL(input); assert.equal(url.origin,origin);
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,servername:host,ca,
        path:url.pathname+url.search,method:options.method,
        headers:{...Object.fromEntries(new Headers(options.headers)),Host:host},signal:options.signal},res=>{
        const chunks=[];let length=0;
        res.on('data',chunk=>{length+=chunk.length;if(length>262144)res.destroy(Error('Oversize response'));else chunks.push(chunk)});
        res.on('end',()=>resolve(new Response(res.statusCode===204?null:Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
        res.on('error',reject);
      });
      req.setTimeout(10_000,()=>req.destroy(Error('OIDC timeout')));req.on('error',reject);req.end(options.body?.toString());
    });
  };
  const config=await oidc.discovery(new URL(issuer),'mumix-portal',
    {client_secret:clients.portal.secret,id_token_signed_response_alg:'RS256'},
    oidc.ClientSecretBasic(clients.portal.secret),
    {timeout:5,execute:[oidc.enableNonRepudiationChecks],[oidc.customFetch]:localFetch});
  const verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState(),nonce=oidc.randomNonce();
  const url=oidc.buildAuthorizationUrl(config,{redirect_uri:callback,scope:'openid',state,nonce,
    prompt:'login',code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});
  const browser=await chromium.launch({executablePath:process.env.IDENTITY_TEST_CHROMIUM,
    args:['--no-proxy-server','--host-resolver-rules=MAP '+host+':443 127.0.0.1:'+port+', MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();
  await page.route(callback+'?**',route=>route.fulfill({status:200,body:'Synthetic callback'}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.locator('#username').fill(admin.username);
  await page.locator('#password').fill(admin.password);
  await page.locator('#kc-login').click();
  await page.locator('#otp').waitFor();
  const remaining=30-Date.now()/1000%30;
  if(remaining<5)await new Promise(r=>setTimeout(r,(remaining+1)*1000));
  await page.locator('#otp').fill(totp(admin.totp,Math.floor(Date.now()/30000)));
  await page.locator('#kc-login').click();
  await page.waitForURL(u=>u.origin===origin&&u.pathname==='/portal/callback');
  const tokens=await oidc.authorizationCodeGrant(config,new URL(page.url()),{
    pkceCodeVerifier:verifier,expectedState:state,expectedNonce:nonce,idTokenExpected:true});
  assert.equal(tokens.claims().sub,subject,'Signed subject differs from exact operator lookup');
  assert.equal(permittedProducts(tokens.claims()).length,4,'MFA or product roles missing');
  await context.close();
});
