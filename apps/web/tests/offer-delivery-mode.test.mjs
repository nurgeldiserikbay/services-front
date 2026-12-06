import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createBackendProfessionalOffer,createBackendOrganizationOffer,offerDeliveryFields,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const profile='10000000-0000-4000-8000-000000000001',offer='10000000-0000-4000-8000-000000000002',definition='10000000-0000-4000-8000-000000000003',city='10000000-0000-4000-8000-0000000000AA';
const options={baseUrl:'https://example.test/v1',accountBearer:'a'.repeat(43)};
const response=(row,status=201)=>new Response(JSON.stringify(row),{status,headers:{'cache-control':'private, no-store','content-type':'application/json'}});

test('delivery fields: online carries no city, in-person modes need one',()=>{
 assert.deepEqual(offerDeliveryFields(undefined,undefined),{});
 assert.deepEqual(offerDeliveryFields('online',null),{});
 assert.equal(offerDeliveryFields('online',city),null);
 assert.equal(offerDeliveryFields('at_location',undefined),null);
 assert.equal(offerDeliveryFields('at_location','not-a-uuid'),null);
 assert.equal(offerDeliveryFields('teleport',city),null);
 for(const mode of ['at_location','at_customer','hybrid'])assert.deepEqual(offerDeliveryFields(mode,city),{delivery_mode:mode,city_id:city.toLowerCase()});
});

test('professional draft sends delivery mode and city only for in-person offers',async()=>{
 const row={id:offer,professional_id:profile,definition_id:definition,title:'Haircut',status:'draft',revision:1};
 const input={...options,profileId:profile,definitionId:definition,title:'Haircut',idempotencyKey:offer};
 let sent;
 await createBackendProfessionalOffer({...input,transport:async(_url,init)=>{sent=JSON.parse(init.body);return response(row);}});
 assert.deepEqual(sent,{definition_id:definition,title:'Haircut'});
 await createBackendProfessionalOffer({...input,deliveryMode:'at_customer',cityId:city,transport:async(_url,init)=>{sent=JSON.parse(init.body);return response(row);}});
 assert.deepEqual(sent,{definition_id:definition,title:'Haircut',delivery_mode:'at_customer',city_id:city.toLowerCase()});
 await assert.rejects(createBackendProfessionalOffer({...input,deliveryMode:'at_location',transport:async()=>assert.fail('must not call backend')}),AccountSessionTransportUnavailable);
});

test('organization draft forwards the same delivery fields',async()=>{
 const row={id:offer,organization_id:profile,definition_id:definition,title:'Cleaning',status:'draft',revision:1};
 let sent;
 await createBackendOrganizationOffer({...options,organizationId:profile,definitionId:definition,title:'Cleaning',idempotencyKey:offer,deliveryMode:'hybrid',cityId:city,transport:async(_url,init)=>{sent=JSON.parse(init.body);return response(row);}});
 assert.deepEqual(sent,{definition_id:definition,title:'Cleaning',delivery_mode:'hybrid',city_id:city.toLowerCase()});
});

test('BFF offer routes accept only the documented body shapes',()=>{
 for(const file of ['src/app/api/account/profiles/[id]/offers/route.ts','src/app/api/account/organizations/[id]/offers/route.ts']){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(source,/ALLOWED_BODIES=new Set\(\['definition_id,title','definition_id,delivery_mode,title','city_id,definition_id,delivery_mode,title'\]\)/);
  assert.match(source,/if\(!offerDeliveryFields\(fields\.delivery_mode,fields\.city_id\)\)return reply\(400,'INVALID_REQUEST'\)/);
  assert.match(source,/idempotencyKey:key,deliveryMode,cityId\}/);
 }
});

test('both offer forms render the delivery picker instead of a fixed online label',()=>{
 for(const file of ['src/app/[locale]/account/profiles/CreateOfferForm.tsx','src/app/[locale]/account/organizations/[id]/offers/CreateOfferForm.tsx']){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(source,/<OfferDeliveryFields /);
  assert.match(source,/\.\.\.deliveryBody\(delivery\)/);
  assert.doesNotMatch(source,/Онлайн-услуга/);
 }
});
