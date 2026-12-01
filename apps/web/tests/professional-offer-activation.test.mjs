import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activateBackendProfessionalOffer,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const profileId='10000000-0000-4000-8000-000000000001',offerId='10000000-0000-4000-8000-000000000002';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43),profileId,offerId,revision:1,action:'publish'};
const row={id:offerId,revision:2,status:'published'};
const response=(body=row,headers={'cache-control':'private, no-store','content-type':'application/json'})=>new Response(JSON.stringify(body),{status:201,headers});
test('activation binds action, owner route and revision',async()=>{
 for(const action of ['publish','resume']){
  const status='published';
  const result=await activateBackendProfessionalOffer({...options,action,transport:async(url,init)=>{
   assert.equal(url,'https://example.test/v1/me/professional-profiles/'+profileId+'/offers/'+offerId+'/'+action);
   assert.equal(init.method,'POST');assert.equal(init.headers['If-Match'],'"1"');assert.equal(init.headers.Authorization,'Bearer '+options.accountBearer);
   assert.equal(init.body,'{}');assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
   return response({...row,status});
  }});
  assert.deepEqual(result,{kind:'updated',id:offerId,revision:2,status});
 }
});
test('activation rejects forged or stale receipts',async()=>{
 for(const bad of [{...row,id:profileId},{...row,revision:1},{...row,status:'archived'},{...row,secret:'x'}])
  await assert.rejects(activateBackendProfessionalOffer({...options,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
});
test('activation rejects redirects and public cache',async()=>{
 await assert.rejects(activateBackendProfessionalOffer({...options,transport:async()=>response(row,{'content-type':'application/json','cache-control':'public, no-store'})}),AccountSessionTransportUnavailable);
 await assert.rejects(activateBackendProfessionalOffer({...options,transport:async()=>new Response(null,{status:302})}),AccountSessionTransportUnavailable);
});
test('activation conceals unauthorized targets and maps conflict',async()=>{
 for(const status of [401,403,404,409])assert.deepEqual(await activateBackendProfessionalOffer({...options,transport:async()=>new Response(null,{status})}),{kind:status===409?'conflict':'not_found'});
});
test('invalid commands never reach transport',async()=>{
 for(const patch of [{action:'pause'},{revision:0},{revision:2147483647},{offerId:'bad'},{profileId:'bad'}])
  await assert.rejects(activateBackendProfessionalOffer({...options,...patch,transport:async()=>assert.fail('unexpected request')}),AccountSessionTransportUnavailable);
});
