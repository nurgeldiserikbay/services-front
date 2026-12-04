import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validCustomerReviewBody,submitBackendCustomerReview,readBackendCustomerReviewEligibility,validReviewReportBody,submitBackendReviewReport} from '../src/lib/account-session-transport.mjs';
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

test('eligibility read accepts only coherent private owner projection',async()=>{
 const response=(value,cache='private, no-store')=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json','cache-control':cache}});
 for(const value of [{target:'professional',state:'eligible'},{target:'organization',state:'submitted'},{target:null,state:'unavailable'}]){
  assert.deepEqual(await readBackendCustomerReviewEligibility({...input,transport:async(url,options)=>{
   assert.equal(url,input.baseUrl+'/account/requests/'+requestId+'/review-eligibility');
   assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
   assert.equal(options.headers.Authorization,'Bearer '+input.accountBearer);return response(value);
  }}),value);
 }
 for(const value of [{target:null,state:'eligible'},{target:'organization',state:'unavailable'},{target:'location',state:'eligible'},{target:'professional',state:'submitted',id}]){
  await assert.rejects(readBackendCustomerReviewEligibility({...input,transport:async()=>response(value)}));
 }
 await assert.rejects(readBackendCustomerReviewEligibility({...input,transport:async()=>response({target:null,state:'unavailable'},'public, no-store')}));
 for(const status of [401,404,302,503])await assert.rejects(readBackendCustomerReviewEligibility({...input,transport:async()=>new Response(null,{status})}));
});

test('review report transport only forwards enumerated reason and validates private receipt',async()=>{
 const body={reason_code:'SPAM'},opts={...input,reviewId:requestId,body};
 for(const invalid of [null,[],{}, {reason_code:'POLICY_COMPLIANT'},{...body,person_id:id},{get reason_code(){throw Error('getter');}}]){
  assert.equal(validReviewReportBody(invalid),false);
  await assert.rejects(submitBackendReviewReport({...opts,body:invalid,transport:async()=>assert.fail('must not forward')}));
 }
 assert.deepEqual(await submitBackendReviewReport({...opts,transport:async(url,options)=>{
  assert.equal(url,input.baseUrl+'/account/reviews/'+requestId+'/reports');
  assert.equal(options.headers.Authorization,'Bearer '+input.accountBearer);
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'manual');
  assert.deepEqual(JSON.parse(options.body),body);
  return receipt({id,status:'submitted'});
 }}),{kind:'submitted',id});
 for(const [status,kind] of [[400,'invalid'],[404,'not_found'],[409,'conflict']])
  assert.deepEqual(await submitBackendReviewReport({...opts,transport:async()=>new Response(null,{status})}),{kind});
 for(const value of [{id,status:'hidden'},{id,status:'submitted',reporter_id:id},{id:'bad',status:'submitted'}])
  await assert.rejects(submitBackendReviewReport({...opts,transport:async()=>receipt(value)}));
 await assert.rejects(submitBackendReviewReport({...opts,transport:async()=>new Response(JSON.stringify({id,status:'submitted'}),{status:201,headers:{'content-type':'application/json','cache-control':'public, no-store'}})}));
});
