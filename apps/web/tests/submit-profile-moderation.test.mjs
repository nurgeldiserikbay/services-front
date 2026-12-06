import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {submitBackendProfessionalProfileModeration,AccountSessionTransportUnavailable} from '../src/lib/account-session-transport.mjs';
const id=randomUUID(),caseId=randomUUID(),accountBearer=randomBytes(32).toString('base64url');
const options={baseUrl:'https://api.example.test/v1',id,version:3,accountBearer};
const response=(data,status=201,cache='private, no-store')=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':cache}});
test('moderation submission sends empty body, owner proof and strong version',async()=>{
 assert.equal(await submitBackendProfessionalProfileModeration({...options,transport:async(url,init)=>{
  assert.equal(url,options.baseUrl+'/me/professional-profiles/'+id+'/submit-moderation');
  assert.equal(init.method,'POST');assert.equal(init.headers.Authorization,'Bearer '+accountBearer);
  assert.equal(init.headers['If-Match'],'"3"');assert.equal(init.body,'{}');
  assert.equal(init.credentials,'omit');assert.equal(init.redirect,'manual');
  return response({case_id:caseId,profile_id:id,profile_version:3,state:'decision'});
 }}),'submitted');
 assert.equal(await submitBackendProfessionalProfileModeration({...options,transport:async()=>response({},409)}),'conflict');
 for(const payload of [{case_id:caseId,profile_id:id,profile_version:2,state:'decision'},
  {case_id:caseId,profile_id:id,profile_version:3,state:'closed'},
  {case_id:caseId,profile_id:id,profile_version:3,state:'decision',extra:1}]){
  await assert.rejects(submitBackendProfessionalProfileModeration({...options,transport:async()=>response(payload)}),AccountSessionTransportUnavailable);
 }
 await assert.rejects(submitBackendProfessionalProfileModeration({...options,transport:async()=>response({case_id:caseId,profile_id:id,profile_version:3,state:'decision'},201,'public')}),AccountSessionTransportUnavailable);
});
test('moderation BFF shares the publication gate and CSRF session check',()=>{
 const route=readFileSync(new URL('../src/app/api/account/profiles/[id]/submit-moderation/route.ts',import.meta.url),'utf8');
 assert.match(route,/SERVICES_WEB_ENABLE_PROFESSIONAL_PROFILE_PUBLICATION/);
 assert.match(route,/authenticateAccountWebMutation/);
 assert.match(route,/SUBMITTED_FOR_MODERATION/);
});
