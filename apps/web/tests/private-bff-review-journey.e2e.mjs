import assert from 'node:assert/strict';
import {createCipheriv,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {sealAccountWebSession} from '../src/lib/account-web-session-core.mjs';

// Run only against disposable CI database + test-only encrypted web sessions.
// Does not simulate OTP verification or authorize production login.
assert.equal(process.env.CI,'true');
assert.ok(process.env.RUNNER_TEMP);
const {Client}=createRequire(new URL('../../../services-back/package.json',import.meta.url))('pg');
const webKey=Buffer.from((await readFile(join(process.env.RUNNER_TEMP,
 'services-private-bff-account-key'),'utf8')).trim(),'base64');
const hmacKey=Buffer.from(process.env.ACCOUNT_SESSION_HMAC_KEY??'','base64');
assert.equal(webKey.length,32);
assert.equal(hmacKey.length,32);
const base=process.env.PRIVATE_BFF_TEST_BASE_URL??'http://127.0.0.1:3001';
const users=[randomUUID(),randomUUID(),randomUUID()];
const persons=[randomUUID(),randomUUID(),randomUUID()];
const sessions=[randomUUID(),randomUUID()];
const org=randomUUID(),def=randomUUID(),offer=randomUUID();
const owned=[randomUUID(),randomUUID()],foreign=randomUUID();
const bearer=[randomBytes(32).toString('base64url'),randomBytes(32).toString('base64url')];
const seal=bearer.map(token=>sealAccountWebSession(webKey,token,600));
const cookies=seal.map(s=>'__Host-services_account_web='+s.cookie);
const hashes=bearer.map(token=>createHmac('sha256',hmacKey)
 .update('services-session:v1\0').update(token).digest('hex'));
const db=new Client({connectionString:process.env.DATABASE_URL});
const read=async cookie=>fetch(new URL('/ru/account/my-requests',base),{
 headers:{Cookie:cookie},redirect:'manual',signal:AbortSignal.timeout(8000),
});
const mutation=async({cookie=cookies[0],csrf=seal[0].csrf,id=owned[0],version=1,
 origin='https://services.example.test',site='same-origin'}={})=>fetch(
 new URL('/api/account/requests/'+id+'/complete',base),{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
  headers:{Cookie:cookie,Origin:origin,'Sec-Fetch-Site':site,
   'X-Services-CSRF':csrf,'If-Match':'"'+version+'"',
   'Content-Type':'application/json'},
  body:'{}',
 });
let connected=false;
try{
 await db.connect();connected=true;
 for(let i=0;i<3;i++){
  await db.query('INSERT INTO users(id) VALUES($1)',[users[i]]);
  await db.query('INSERT INTO persons(id,user_id) VALUES($1,$2)',
   [persons[i],users[i]]);
 }
 for(let i=0;i<2;i++){
  await db.query(`INSERT INTO sessions(id,user_id,token_hash,family_id,expires_at)
   VALUES($1,$2,$3,$4,now()+interval '15 minutes')`,
   [sessions[i],users[i],hashes[i],randomUUID()]);
 }
 await db.query(`INSERT INTO organizations(id,owner_person_id,slug,name,status)
  VALUES($1,$2,$3,'Customer journey seller','ACTIVE')`,
  [org,persons[2],'customer-e2e-'+randomUUID()]);
 await db.query(`INSERT INTO service_definitions(id,code,name)
  VALUES($1,$2,'Customer journey service')`,
  [def,'customer-e2e-'+randomUUID()]);
 await db.query(`INSERT INTO service_offers
  (id,definition_id,organization_id,title,status,delivery_mode,contacts)
  VALUES($1,$2,$3,'Customer journey offer','PUBLISHED','online','{}'::jsonb)`,
  [offer,def,org]);
 for(const [id,customer,status] of [
  [owned[0],persons[0],'ACCEPTED'],
  [owned[1],persons[0],'PENDING'],
  [foreign,persons[1],'ACCEPTED'],
 ]){
  await db.query(`INSERT INTO service_requests
   (id,offer_id,customer_person_id,source_context,
    seller_organization_id,status,accepted_at,note)
   VALUES($1,$2,$3,'ORGANIZATION',$4,$5::"RequestStatus",
    CASE WHEN $5='ACCEPTED' THEN now() ELSE NULL END,
    'SECRET JOURNEY NOTE')`,[id,offer,customer,org,status]);
 }



 const complete=await mutation();
 assert.equal(complete.status,200);
 const comment='Verified review '+randomUUID();
 const submit=(cookie=cookies[0],csrf=seal[0].csrf,id=owned[0])=>fetch(new URL('/api/account/requests/'+id+'/reviews',base),{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
  headers:{Cookie:cookie,Origin:'https://services.example.test','Sec-Fetch-Site':'same-origin','X-Services-CSRF':csrf,'Content-Type':'application/json'},
  body:JSON.stringify({target:'organization',rating:5,comment}),
 });
 const page=await read(cookies[0]);assert.equal(page.status,200);
 const eligibleHtml=await page.text();
 assert.match(eligibleHtml,/Оставить отзыв/);
 assert.match(eligibleHtml,/Исполнитель: (?:<!-- -->)?Компания/);
 assert.doesNotMatch(eligibleHtml,/<option value="professional"/);
 assert.match(eligibleHtml,new RegExp('name="rating-'+owned[0]+'"'));
 assert.equal((await submit(cookies[1],seal[1].csrf)).status,404);
 assert.equal((await submit(cookies[0],'invalid')).status,404);
 const response=await submit();assert.equal(response.status,201);
 const receipt=await response.json();assert.equal(receipt.code,'SUBMITTED');assert.equal(receipt.target,'organization');
 const review=receipt.id;
 assert.equal((await submit()).status,409);
 const submittedPage=await read(cookies[0]);assert.equal(submittedPage.status,200);
 const submittedHtml=await submittedPage.text();
 assert.match(submittedHtml,/Отзыв уже отправлен/);
 assert.doesNotMatch(submittedHtml,new RegExp('name="rating-'+owned[0]+'"'));
 const publicPage=async()=>{
  const res=await fetch(new URL('/ru/organizations/'+org,base),{redirect:'manual',signal:AbortSignal.timeout(8000)});
  assert.equal(res.status,200);return res.text();
 };
 const beforePublication=await publicPage();
 assert.ok(!beforePublication.includes(comment));
 assert.match(beforePublication,/Оценок пока нет/);
 const staff=randomUUID(),adminUser=randomUUID(),session=randomUUID(),grant=randomUUID();
 const adminToken=randomBytes(32).toString('base64url');
 const key=Buffer.from((await readFile(join(process.env.RUNNER_TEMP,'services-integration-admin-cookie-key'),'utf8')).trim(),'base64');
 const pepper=Buffer.from((await readFile(join(process.env.RUNNER_TEMP,'services-integration-admin-hmac-key'),'utf8')).trim(),'base64');
 assert.equal(key.length,32);assert.equal(pepper.length,32);
 const hash=createHmac('sha256',pepper).update('services-platform-admin-session:v1\0').update(adminToken).digest('hex');
 await db.query('INSERT INTO users(id) VALUES($1)',[adminUser]);
 await db.query("INSERT INTO platform_admin_staff(id,user_id,role) VALUES($1,$2,'operator')",[staff,adminUser]);
 await db.query("INSERT INTO platform_admin_sessions(id,staff_id,token_hash,mfa_verified_at,expires_at) VALUES($1,$2,$3,now()-interval '1 minute',now()+interval '10 minutes')",[session,staff,hash]);
 await db.query("INSERT INTO platform_admin_totp_factors(staff_id,encrypted_secret,key_version,created_at,activated_at) VALUES($1,'integration-test-placeholder-encrypted-envelope','test-v1',now()-interval '4 minutes',now()-interval '3 minutes')",[staff]);
 await db.query('INSERT INTO platform_admin_grants(id,staff_id,scope) VALUES($1,$2,$3)',[grant,staff,'review:'+review]);
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('services-admin-bff-session:v1'));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify({token:adminToken,expiresAt:Date.now()+600000})),cipher.final()]);
 const sealed=['v1',iv.toString('base64url'),encrypted.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
 const adminCookie='__Host-services-admin-session='+sealed;
 const adminCsrf=createHmac('sha256',key).update('services-admin-moderation-csrf:v1\0').update(sealed).digest('hex');
 const adminBase='http://localhost:3110';
 const decision=(action,expected_state,csrf=adminCsrf,reason_code)=>fetch('http://127.0.0.1:3110/api/moderation/reviews/'+review+'/decision',{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
  headers:{Cookie:adminCookie,Origin:adminBase,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json','x-services-admin-csrf':csrf},
  body:JSON.stringify({action,expected_state,...(reason_code===undefined?{}:{reason_code})}),
 });
 const adminPage=await fetch(adminBase+'/moderation',{headers:{Cookie:adminCookie},signal:AbortSignal.timeout(8000)});
 assert.equal(adminPage.status,200);
 const html=await adminPage.text();assert.ok(html.includes(comment));assert.ok(!html.includes(adminToken));
 assert.equal((await decision('START_REVIEW','SUBMITTED','invalid')).status,404);
 assert.equal((await decision('START_REVIEW','SUBMITTED')).status,200,'valid admin CSRF and canonical Next.js origin must allow scoped review');
 assert.equal((await decision('PUBLISH','UNDER_REVIEW')).status,400);
 assert.equal((await decision('PUBLISH','UNDER_REVIEW',adminCsrf,'SPAM')).status,400);
 assert.equal((await decision('PUBLISH','UNDER_REVIEW',adminCsrf,'POLICY_COMPLIANT')).status,200);
 const publishedPage=await publicPage();
 assert.ok(publishedPage.includes(comment));
 assert.match(publishedPage,/<strong>5,00(?:<!-- -->)? \/ 5<\/strong>/,'server rendered aggregate rating');
 assert.match(publishedPage,/Количество отзывов: /);
 assert.equal((await decision('HIDE','PUBLISHED')).status,400);
 assert.equal((await decision('HIDE','PUBLISHED',adminCsrf,'POLICY_COMPLIANT')).status,400);
 assert.equal((await decision('HIDE','PUBLISHED',adminCsrf,'SPAM')).status,200);
 assert.ok(!(await publicPage()).includes(comment));
 assert.deepEqual((await db.query('SELECT status::text FROM reviews WHERE id=$1',[review])).rows,[{status:'HIDDEN'}]);
 const audit=(await db.query('SELECT to_state::text,reason_code FROM review_moderation_events WHERE review_id=$1',[review])).rows;
 assert.equal(audit.length,3);
 assert.deepEqual(Object.fromEntries(audit.map(row=>[row.to_state,row.reason_code])),{UNDER_REVIEW:null,PUBLISHED:'POLICY_COMPLIANT',HIDDEN:'SPAM'});
 await db.query('UPDATE platform_admin_sessions SET revoked_at=now() WHERE id=$1',[session]);
 assert.equal((await decision('HIDE','PUBLISHED',adminCsrf,'SPAM')).status,503);
 console.log('Live review submission, admin moderation and public visibility PASS');
}finally{
 // Immutable audit evidence and its fixture references remain in disposable CI DB.
 // Revoke test account sessions even on failure.
 if(connected){await db.query('UPDATE sessions SET revoked_at=now() WHERE id=ANY($1::uuid[])',[sessions]).catch(()=>{});await db.end();}
}
