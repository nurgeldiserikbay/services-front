import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validCustomerReviewBody,submitBackendCustomerReview} from '../src/lib/account-session-transport.mjs';
const requestId='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
const body={target:'professional',rating:5,comment:'Good'};
const input={baseUrl:'https://backend.example/v1',accountBearer:'a'.repeat(43),requestId,body};
const receipt=(value={id,target:'professional',status:'submitted'})=>new Response(JSON.stringify(value),{status:201,headers:{'content-type':'application/json','cache-control':'private, no-store'}});
test('customer review rejects invalid and overposted bodies',()=>{
 assert.equal(validCustomerReviewBody(body),true);
 for(const invalid of [null,[],{...body,rating:0},{...body,rating:6},{...body,rating:1.5},{...body,customer_id:id},{...body,comment:'x'.repeat(3001)},{...body,comment:'x\ny'},{...body,target:'location'}])assert.equal(validCustomerReviewBody(invalid),false);
});
test('customer review forwards only validated input and checks receipt',async()=>{
 assert.deepEqual(await submitBackendCustomerReview({...input,transport:async(url,options)=>{
  assert.equal(url,input.baseUrl+'/account/requests/'+requestId+'/reviews');
  assert.equal(options.headers.Authorization,'Bearer '+input.accountBearer);
  assert.equal(options.credentials,'omit');assert.deepEqual(JSON.parse(options.body),body);
  return receipt();
 }}),{kind:'submitted',id,target:'professional'});
});
test('customer review denies mismatched receipts and handles conflict',async()=>{
 await assert.rejects(submitBackendCustomerReview({...input,transport:async()=>receipt({id,target:'organization',status:'submitted'})}));
 await assert.rejects(submitBackendCustomerReview({...input,transport:async()=>receipt({id,target:'professional',status:'published'})}));
 assert.deepEqual(await submitBackendCustomerReview({...input,transport:async()=>new Response(null,{status:409})}),{kind:'conflict'});
});
