import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
 AccountSessionTransportUnavailable,
 submitBackendOfferModeration,readBackendOfferModerationStatus,
 submitBackendOrganizationOfferModeration,readBackendOrganizationOfferModerationStatus,
 activateBackendProfessionalOffer,activateBackendOrganizationOffer,
 withdrawBackendProfessionalOffer,withdrawBackendOrganizationOffer,
} from '../src/lib/account-session-transport.mjs';
const owner='10000000-0000-4000-8000-000000000001',offerId='10000000-0000-4000-8000-000000000002',caseId='10000000-0000-4000-8000-000000000003';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43),profileId:owner,organizationId:owner,offerId,revision:7};
const submission={case_id:caseId,offer_id:offerId,offer_revision:7,state:'triage'};
const status={offer_id:offerId,offer_revision:7,state:'pending'};
const cases=[
 [submitBackendOfferModeration,submission,201,{}],
 [submitBackendOrganizationOfferModeration,submission,201,{}],
 [readBackendOfferModerationStatus,status,200,{}],
 [readBackendOrganizationOfferModerationStatus,status,200,{}],
 [activateBackendProfessionalOffer,{id:offerId,revision:8,status:'published'},201,{action:'publish'}],
 [activateBackendOrganizationOffer,{id:offerId,revision:8,status:'published'},201,{action:'publish'}],
 [withdrawBackendProfessionalOffer,{id:offerId,revision:8,status:'paused'},201,{action:'pause'}],
 [withdrawBackendOrganizationOffer,{id:offerId,revision:8,status:'paused'},201,{action:'pause'}],
];
for(const [fn,row,code,extra] of cases){
 test(fn.name+' enforces streamed byte limit without trusting Content-Length',async()=>{
  const json=JSON.stringify(row);
  const response=(size,declared)=>{
   const bytes=new TextEncoder().encode(json.padEnd(size,' '));
   let offset=0;
   const body=new ReadableStream({pull(controller){
    if(offset===bytes.length){controller.close();return;}
    const end=Math.min(offset+127,bytes.length);
    controller.enqueue(bytes.slice(offset,end));offset=end;
   }});
   return new Response(body,{status:code,headers:{'cache-control':'private, no-store','content-type':'application/json',...(declared===undefined?{}:{'content-length':String(declared)})}});
  };
  for(const size of [json.length,512]){
   const result=await fn({...options,...extra,transport:async()=>response(size)});
   assert.ok(result);
  }
  for(const declared of [undefined,512,json.length]){
   await assert.rejects(fn({...options,...extra,transport:async()=>response(513,declared)}),AccountSessionTransportUnavailable);
  }
 });
}
