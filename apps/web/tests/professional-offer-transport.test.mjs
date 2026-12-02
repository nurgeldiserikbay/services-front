import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validDraftOfferEdit,updateBackendProfessionalOffer,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const profileId='10000000-0000-4000-8000-000000000001',offerId='10000000-0000-4000-8000-000000000002';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43),profileId,offerId,revision:1,body:{title:' New title ',price_label:null}};
const row={id:offerId,definition_id:profileId,title:'New title',price_label:null,status:'draft',revision:2,delivery_mode:'online'};
const response=(body=row,headers={'cache-control':'private, no-store','content-type':'application/json'})=>new Response(JSON.stringify(body),{status:200,headers});
test('draft edit validation rejects ownership and state fields',()=>{
 assert.equal(validDraftOfferEdit({price_label:null}),true);
 for(const body of [{},{status:'published'},{title:'ab'},{price_label:12},{price_label:' '},{title:'bad\nname'}])assert.equal(validDraftOfferEdit(body),false);
});
test('edit sends normalized patch and revision and verifies receipt',async()=>{
 const result=await updateBackendProfessionalOffer({...options,transport:async(url,init)=>{
  assert.equal(url,'https://example.test/v1/me/professional-profiles/'+profileId+'/offers/'+offerId);
  assert.equal(init.method,'PATCH');assert.equal(init.headers['If-Match'],'"1"');assert.equal(init.headers.Authorization,'Bearer '+options.accountBearer);
  assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');assert.deepEqual(JSON.parse(init.body),{title:'New title',price_label:null});
  return response();
 }});
 assert.deepEqual(result,{kind:'updated',id:offerId,revision:2});
});
test('edit rejects wrong receipt, public cache and redirect',async()=>{
 for(const bad of [{...row,id:profileId},{...row,revision:1},{...row,status:'published'},{...row,status:'archived'},{...row,status:'unknown'},{...row,title:'Different'},{...row,price_label:'5000'},{...row,secret:'x'}])
  await assert.rejects(updateBackendProfessionalOffer({...options,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
 await assert.rejects(updateBackendProfessionalOffer({...options,transport:async()=>response(row,{'content-type':'application/json','cache-control':'public, no-store'})}),AccountSessionTransportUnavailable);
 await assert.rejects(updateBackendProfessionalOffer({...options,transport:async()=>new Response(null,{status:302})}),AccountSessionTransportUnavailable);
});
test('edit maps conflict and conceals unauthorized targets',async()=>{
 for(const status of [401,403,404,409])assert.deepEqual(await updateBackendProfessionalOffer({...options,transport:async()=>new Response(null,{status})}),{kind:status===409?'conflict':'not_found'});
});
test('invalid input never reaches transport',async()=>{
 for(const patch of [{revision:0},{revision:2147483647},{offerId:'bad'},{body:{status:'published'}}])
  await assert.rejects(updateBackendProfessionalOffer({...options,...patch,transport:async()=>assert.fail('unexpected request')}),AccountSessionTransportUnavailable);
});

test('paused offer edit accepts only a matching revision and normalized receipt',async()=>{
 const paused={...row,status:'paused'};
 assert.deepEqual(await updateBackendProfessionalOffer({...options,transport:async()=>response(paused)}),{kind:'updated',id:offerId,revision:2});
 for(const bad of [{...paused,revision:3},{...paused,id:profileId},{...paused,title:'Wrong title'}]){
  await assert.rejects(updateBackendProfessionalOffer({...options,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
 }
});
