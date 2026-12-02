import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sealAccountWebSession} from '../src/lib/account-web-session-core.mjs';
import {randomBytes,randomUUID} from 'node:crypto';

// Run against a separate production Next.js instance with private flags
// deliberately enabled but WITHOUT a trusted login or guest capability.
// Authentication must still fail closed. No real user or staging credentials.
const base=process.env.PRIVATE_BFF_TEST_BASE_URL??'http://127.0.0.1:3001';
const id=randomUUID();
const csrf=randomBytes(32).toString('base64url');
const forged=randomBytes(24).toString('base64url');
const fakeCookies=[
  '',
  '__Host-services_account_web='+forged+'; __Host-services_guest_request='+forged,
];
const checks=[
 {label:'guest status without request proof',path:`/api/guest-requests/${id}/status`,method:'GET',status:404,code:'NOT_FOUND'},
 {label:'seller inbox without account session',path:'/api/seller/requests',method:'GET',status:401,code:'AUTH_REQUIRED'},
 {label:'seller accept without account session',path:`/api/seller/requests/${id}/accept`,method:'POST',status:401,code:'AUTH_REQUIRED'},
 {label:'seller decline without account session',path:`/api/seller/requests/${id}/decline`,method:'POST',status:401,code:'AUTH_REQUIRED'},
];
for(const check of checks){
 for(const cookie of fakeCookies){
  const payload={version:1,csrf_token:csrf,idempotency_key:randomUUID()};
  const response=await fetch(new URL(check.path,base),{
   method:check.method,redirect:'manual',signal:AbortSignal.timeout(8000),
   headers:{
    'Sec-Fetch-Site':'same-origin',
    ...(cookie?{Cookie:cookie}:{}),
    ...(check.method==='POST'?{
      'Origin':'https://services.example.test',
      'Content-Type':'application/json',
    }:{}),
   },
   ...(check.method==='POST'?{body:JSON.stringify(payload)}:{}),
  });
  assert.equal(response.status,check.status,check.label+' must fail without a trusted session');
  assert.match(response.headers.get('cache-control')??'',/\bno-store\b/i);
  assert.match(response.headers.get('x-robots-tag')??'',/\bnoindex\b/i);
  assert.match(response.headers.get('referrer-policy')??'',/\bno-referrer\b/i);
  assert.equal(response.headers.get('set-cookie'),null,'denied request must not issue a cookie');
  const body=await response.text();
  assert.ok(body.length<1024,'private error must remain bounded');
  const json=JSON.parse(body);
  assert.equal(json.code,check.code);
  assert.ok(!body.includes(forged)&&!body.includes(csrf),'credentials must not echo');
 }
}
// Cross-site intent is rejected independently of forged credentials.
for(const path of ['/api/seller/requests',
 `/api/guest-requests/${id}/status`]){
 const response=await fetch(new URL(path,base),{
  headers:{'Sec-Fetch-Site':'cross-site'},redirect:'manual',
  signal:AbortSignal.timeout(8000),
 });
 assert.equal(response.status,404,'cross-site private reads must remain unavailable');
 assert.match(response.headers.get('cache-control')??'',/no-store/i);
}
console.log('Enabled private BFF routes still reject missing, forged and cross-site proofs');

const corporate='/api/account/organizations/'+id+'/offers';
const item=corporate+'/'+randomUUID();
for(const [method,path] of [['POST',corporate],['PATCH',item],...['submit-moderation','publish','resume','pause','archive'].map(action=>['POST',item+'/'+action])]){
 for(const cookie of fakeCookies){
  for(const crossSite of [false,true]){
   const response=await fetch(new URL(path,base),{
    method,redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{'Sec-Fetch-Site':crossSite?'cross-site':'same-origin','Origin':crossSite?'https://untrusted.example.test':'https://services.example.test',
     'Content-Type':'application/json','x-services-csrf':csrf,'If-Match':'"1"','Idempotency-Key':randomUUID(),...(cookie?{Cookie:cookie}:{})},
    body:'{}',
   });
   assert.equal(response.status,404,'corporate mutation must deny missing or forged session');
   assert.match(response.headers.get('cache-control')??'',/no-store/i);
   assert.match(response.headers.get('x-robots-tag')??'',/noindex/i);
   assert.match(response.headers.get('referrer-policy')??'',/no-referrer/i);
   assert.equal(response.headers.get('set-cookie'),null);
   const text=await response.text();
   assert.ok(text.length<1024&&!text.includes(forged)&&!text.includes(csrf));
   assert.deepEqual(JSON.parse(text),{code:'UNAVAILABLE'});
  }
 }
}
console.log('Corporate BFF rejects anonymous, forged and cross-site mutation requests');

 // A genuine encrypted fixture cookie, but deliberately no live backend bearer.
 // Correct CSRF must reach body validation; incorrect CSRF must stop earlier.
 const keyPath=process.env.CORPORATE_CSRF_TEST_KEY_FILE;
 assert.ok(keyPath,'isolated CI session key file required');
 const key=Buffer.from(readFileSync(keyPath,'utf8').trim(),'base64');
 const issued=sealAccountWebSession(key,randomBytes(32).toString('base64url'),300);
 const cookie='__Host-services_account_web='+issued.cookie;
 for(const [method,path] of [['POST',corporate],['PATCH',item],...['submit-moderation','publish','resume','pause','archive'].map(action=>['POST',item+'/'+action])]){
  for(const [proof,origin,site,expected] of [
   [undefined,'https://services.example.test','same-origin',404],
   [csrf,'https://services.example.test','same-origin',404],
   [issued.csrf,'https://untrusted.example.test','cross-site',404],
   [issued.csrf,'https://services.example.test','same-origin',400],
  ]){
   const response=await fetch(new URL(path,base),{
    method,redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{Cookie:cookie,Origin:origin,'Sec-Fetch-Site':site,'Content-Type':'application/json','If-Match':'"1"','Idempotency-Key':randomUUID(),...(proof?{'x-services-csrf':proof}:{})},
    body:'{"invalid":true}',
   });
   assert.equal(response.status,expected,'valid sealed session must still require CSRF and valid body');
   assert.match(response.headers.get('cache-control')??'',/no-store/i);
   assert.deepEqual(await response.json(),{code:expected===400?'INVALID_REQUEST':'UNAVAILABLE'});
   assert.equal(response.headers.get('set-cookie'),null);
  }
 }
 console.log('Corporate CSRF boundary verified with a sealed fixture session');
