import assert from 'node:assert/strict';
import {test} from 'node:test';
import {listBackendOrganizations,createBackendOrganizationOffer,updateBackendOrganizationOffer,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const org='10000000-0000-4000-8000-000000000001',offer='10000000-0000-4000-8000-000000000002',definition='10000000-0000-4000-8000-000000000003';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43)};
const response=(row,status=200)=>new Response(JSON.stringify(row),{status,headers:{'cache-control':'private, no-store','content-type':'application/json'}});
const item={id:org,name:'Company',status:'active'};
test('organization inventory is private and cursor bound',async()=>{
 const page={items:[item],next_cursor:null};
 assert.deepEqual(await listBackendOrganizations({...options,transport:async(url,init)=>{
  assert.equal(url,options.baseUrl+'/me/organizations');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');return response(page);
 }}),page);
 for(const bad of [{items:[item,item],next_cursor:null},{items:[{...item,owner:'secret'}],next_cursor:null},{items:[item],next_cursor:org},{items:[{...item,status:'deleted'}],next_cursor:null}]){
  await assert.rejects(listBackendOrganizations({...options,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
 }
 await assert.rejects(listBackendOrganizations({...options,cursor:org,transport:async()=>response(page)}),AccountSessionTransportUnavailable);
});
test('corporate creation rejects foreign organization receipts',async()=>{
 const row={id:offer,organization_id:org,definition_id:definition,title:'New offer',status:'draft',revision:1};
 const input={...options,organizationId:org,definitionId:definition,title:row.title,idempotencyKey:definition};
 assert.deepEqual(await createBackendOrganizationOffer({...input,transport:async(url,init)=>{
  assert.equal(url,options.baseUrl+'/me/organizations/'+org+'/offers');assert.equal(init.headers['Idempotency-Key'],definition);return response(row,201);
 }}),{kind:'created',id:offer});
 await assert.rejects(createBackendOrganizationOffer({...input,transport:async()=>response({...row,organization_id:offer},201)}),AccountSessionTransportUnavailable);
});
test('paused correction accepts only exact revision and matching title',async()=>{
 const input={...options,organizationId:org,offerId:offer,revision:4,body:{title:'Corrected'}};
 const row={id:offer,definition_id:definition,title:'Corrected',status:'paused',revision:5,delivery_mode:'online',price_label:null};
 assert.deepEqual(await updateBackendOrganizationOffer({...input,transport:async(url,init)=>{
  assert.equal(url,options.baseUrl+'/me/organizations/'+org+'/offers/'+offer);assert.equal(init.headers['If-Match'],'"4"');return response(row);
 }}),{kind:'updated',id:offer,revision:5});
 for(const bad of [{...row,status:'published'},{...row,revision:4},{...row,title:'Different'}])await assert.rejects(updateBackendOrganizationOffer({...input,transport:async()=>response(bad)}),AccountSessionTransportUnavailable);
});
