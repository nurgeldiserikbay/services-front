import assert from 'node:assert/strict';
import {test} from 'node:test';
import {submitBackendOrganizationOfferModeration,readBackendOrganizationOfferModerationStatus,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const organizationId='10000000-0000-4000-8000-000000000001',offerId='10000000-0000-4000-8000-000000000002',caseId='10000000-0000-4000-8000-000000000003';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43),organizationId,offerId,revision:7};
const receipt={case_id:caseId,offer_id:offerId,offer_revision:7,state:'triage'};
const statusRow={offer_id:offerId,offer_revision:7,state:'pending'};
const response=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'cache-control':'private, no-store','content-type':'application/json',...headers}});
const route=options.baseUrl+'/me/organizations/'+organizationId+'/offers/'+offerId;
test('moderation submission binds owner, exact revision and receipt',async()=>{
 for(const state of ['triage','in_review','decision']){
  const row={...receipt,state};
  assert.deepEqual(await submitBackendOrganizationOfferModeration({...options,transport:async(url,init)=>{
   assert.equal(url,route+'/submit-moderation');assert.equal(init.method,'POST');assert.equal(init.headers['If-Match'],'"7"');assert.equal(init.headers.Authorization,'Bearer '+options.accountBearer);assert.equal(init.body,'{}');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');assert.ok(init.signal);
   return response(row,201);
  }}),{kind:'submitted',receipt:row});
 }
});
test('submission rejects malformed receipts and maps conflict without leaking owner existence',async()=>{
 for(const bad of [{...receipt,offer_id:organizationId},{...receipt,offer_revision:8},{...receipt,case_id:'bad'},{...receipt,state:'approved'},{...receipt,secret:'x'}])await assert.rejects(submitBackendOrganizationOfferModeration({...options,transport:async()=>response(bad,201)}),AccountSessionTransportUnavailable);
 for(const status of [401,403,404,409])assert.deepEqual(await submitBackendOrganizationOfferModeration({...options,transport:async()=>new Response(null,{status})}),{kind:status===409?'conflict':'not_found'});
});
test('private moderation status reads all recognized states without mutation',async()=>{
 for(const state of ['not_submitted','pending','approved','rejected','closed_without_decision','stale_pending']){
  const row={...statusRow,state};
  assert.deepEqual(await readBackendOrganizationOfferModerationStatus({...options,transport:async(url,init)=>{
   assert.equal(url,route+'/moderation-status');assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer '+options.accountBearer);assert.equal(init.body,undefined);assert.equal(init.cache,'no-store');assert.equal(init.redirect,'manual');assert.ok(init.signal);
   return response(row);
  }}),row);
 }
});
test('status rejects cross-offer and malformed projections',async()=>{
 for(const bad of [{...statusRow,offer_id:organizationId},{...statusRow,offer_revision:0},{...statusRow,offer_revision:'7'},{...statusRow,offer_revision:2147483648},{...statusRow,state:'decision'},{...statusRow,actor:'x'}])await assert.rejects(readBackendOrganizationOfferModerationStatus({...options,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
});
test('both transports fail closed for unsafe responses and invalid routes',async()=>{
 for(const [fn,row,code] of [[submitBackendOrganizationOfferModeration,receipt,201],[readBackendOrganizationOfferModerationStatus,statusRow,200]]){
  for(const headers of [{'cache-control':'public, no-store'},{'cache-control':'private'},{'content-type':'text/html'},{'content-range':'bytes 0-10/20'},{'content-length':'99999'}])await assert.rejects(fn({...options,transport:async()=>response(row,code,headers)}),AccountSessionTransportUnavailable);
  await assert.rejects(fn({...options,transport:async()=>new Response(null,{status:302})}),AccountSessionTransportUnavailable);
  let calls=0;await assert.rejects(fn({...options,offerId:'bad',transport:async()=>{calls++;return response(row,code);}}),AccountSessionTransportUnavailable);assert.equal(calls,0);
 }
});
