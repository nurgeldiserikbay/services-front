import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {sealAccountWebSession} from '../src/lib/account-web-session-core.mjs';
import {seedScopedAdmin} from './helpers/admin-integration-session.mjs';
import {exerciseRegisteredCreateChromeRetry} from './helpers/registered-customer-create-chrome.mjs';

// Real HTTP and PostgreSQL, restricted to disposable CI. No production login.
assert.equal(process.env.CI,'true');
const database=new URL(process.env.DATABASE_URL??'');
assert.equal(database.hostname,'127.0.0.1');
assert.equal(database.pathname,'/services_test');
const {Client}=createRequire(new URL('../../../services-back/package.json',import.meta.url))('pg');
const db=new Client({connectionString:database.href});
const webKey=Buffer.from((await readFile(join(process.env.RUNNER_TEMP,'services-private-bff-account-key'),'utf8')).trim(),'base64');
const hmac=Buffer.from(process.env.ACCOUNT_SESSION_HMAC_KEY??'','base64');
assert.equal(webKey.length,32);assert.equal(hmac.length,32);
const base=process.env.PRIVATE_BFF_TEST_BASE_URL??'http://127.0.0.1:3001';
const token=randomBytes(32).toString('base64url'),sealed=sealAccountWebSession(webKey,token,600);
const user=randomUUID(),person=randomUUID(),session=randomUUID(),org=randomUUID(),member=randomUUID(),definition=randomUUID();
const title='Corporate CI '+randomUUID(),key=randomUUID();
const hash=createHmac('sha256',hmac).update('services-session:v1\0').update(token).digest('hex');
const root='/api/account/organizations/'+org+'/offers';
const page='/ru/account/organizations/'+org+'/offers';
const request=(path,method='GET',body,extra={})=>fetch(new URL(path,base),{
 method,redirect:'manual',signal:AbortSignal.timeout(15000),
 headers:{Cookie:'__Host-services_account_web='+sealed.cookie,Origin:'https://services.example.test','Sec-Fetch-Site':'same-origin','x-services-csrf':sealed.csrf,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},
 ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
let offer=null;
await db.connect();
try{
 await db.query('INSERT INTO users(id) VALUES($1)',[user]);
 await db.query('INSERT INTO persons(id,user_id) VALUES($1,$2)',[person,user]);
 await db.query("INSERT INTO sessions(id,user_id,token_hash,family_id,expires_at) VALUES($1,$2,$3,$4,now()+interval '15 minutes')",[session,user,hash,randomUUID()]);
 await db.query("INSERT INTO organizations(id,owner_person_id,slug,name,status) VALUES($1,$2,$3,$4,'ACTIVE')",[org,person,org,title]);
 await db.query("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES($1,$2,$3,'OWNER')",[member,org,user]);
 await db.query('INSERT INTO service_definitions(id,code,name) VALUES($1,$2,$2)',[definition,definition]);
 const list=await request('/ru/account/organizations');
 assert.equal(list.status,200);
 assert.ok((await list.text()).includes(title));
 const create=()=>request(root,'POST',{definition_id:definition,title},{'Idempotency-Key':key});
 const denied=await request(root,'POST',{definition_id:definition,title},{'Idempotency-Key':key,'x-services-csrf':'invalid'});
 assert.equal(denied.status,404);
 const first=await create();assert.equal(first.status,201);
 const receipt=await first.json();assert.equal(receipt.code,'CREATED');offer=receipt.id;
 const replay=await create();assert.equal(replay.status,201);assert.deepEqual(await replay.json(),receipt);
 assert.deepEqual((await db.query('SELECT organization_id::text,professional_id,status::text,revision FROM service_offers WHERE id=$1',[offer])).rows,[{organization_id:org,professional_id:null,status:'DRAFT',revision:1}]);
 const inventory=await request(page);assert.equal(inventory.status,200);
 const html=await inventory.text();assert.ok(html.includes(title)&&!html.includes(token));
 const edit=await request(root+'/'+offer,'PATCH',{title:title+' edited'},{'If-Match':'"1"'});
 assert.equal(edit.status,200);assert.deepEqual(await edit.json(),{code:'UPDATED',id:offer,revision:2});
 assert.equal((await request(root+'/'+offer+'/publish','POST',{}, {'If-Match':'"2"'})).status,409);
 // Exercise real owner BFF -> admin BFF -> moderation API -> PostgreSQL.
 const submitted=await request(root+'/'+offer+'/submit-moderation','POST',{}, {'If-Match':'"2"'});
 assert.equal(submitted.status,200);
 const intake=await submitted.json();
 assert.equal(intake.code,'SUBMITTED');assert.equal(intake.state,'triage');
 const caseId=intake.case_id;
 assert.match(caseId,/^[0-9a-f-]{36}$/);
 const admin=await seedScopedAdmin(db,offer);
 // Separate backend authority from sealed cookie and BFF presentation checks.
 const backendQueue=await admin.readBackendQueue();
 assert.equal(backendQueue.status,200,'scoped MFA fixture must reach backend queue');
 const backendItems=(await backendQueue.json()).items;
 assert.ok(backendItems.some(item=>item.id===caseId&&item.subjectKind==='offer'&&item.state==='triage'),'backend must expose exact submitted case to scoped operator');
 const adminQueue=await fetch('http://localhost:3110/api/moderation/cases',{
  headers:{Cookie:admin.headers.Cookie,'Sec-Fetch-Site':'same-origin'},redirect:'manual',signal:AbortSignal.timeout(5000),
 });
 assert.equal(adminQueue.status,200,'sealed admin session must reach BFF queue');
 assert.deepEqual((await adminQueue.json()).items,backendItems,'BFF must preserve validated scoped queue');

 const mutate=(action,body,extra={})=>fetch('http://localhost:3110/api/moderation/cases/'+caseId+'/'+action,{
  method:'POST',headers:{...admin.headers,...extra},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000),
 });
 // Next.js canonicalizes loopback hostnames; use localhost consistently for URL and Origin.
 const advance=state=>({offer_id:offer,offer_revision:2,state});
 assert.equal((await mutate('offer-advance',advance('in_review'),{'x-services-admin-csrf':'invalid'})).status,404);
 assert.equal((await mutate('offer-advance',advance('decision'))).status,404);
 // Drive the real hydrated Admin forms; no intercepted or mocked mutation responses.
 await exerciseRegisteredCreateChromeRetry({base:'http://localhost:3110',offer,sealedCookie:admin.sealedCookie,cookieName:'__Host-services-admin-session',scheduleScenario:async({send,evaluate,pause})=>{
  const row=`[...document.querySelectorAll('tbody tr')].find(r=>r.querySelector('td code')?.textContent===${JSON.stringify(caseId)})`;
  const wait=async(expression,label)=>{
   for(let i=0;i<180;i++){try{if(await evaluate(expression))return;}catch{}await pause(100);}
   assert.fail(label);
  };
  await send('Page.navigate',{url:'http://localhost:3110/moderation'});
  for(const label of ['Тексеруді бастау','Шешім қабылдауға өткізу','Шешімді тіркеу']){
   const form=`(${row})?.querySelector('form')`;
   await wait(`(()=>{const f=${form};return !!f&&f.innerText.includes(${JSON.stringify(title+' edited')})&&f.querySelector('button[type=submit]')?.textContent===${JSON.stringify(label)}&&f.querySelector('button[type=submit]').disabled})()`,'verified detail and confirmation gate: '+label);
   if(label==='Шешімді тіркеу'){
    // Wait for React hydration using a real checkbox interaction before
    // choosing the decision. SSR select changes can be lost on hydration.
    await wait(`(()=>{const f=${form};const c=f?.querySelector('input[type=checkbox]');if(!c||c.disabled)return false;if(!c.checked)c.click();return c.checked&&!f.querySelector('button[type=submit]').disabled})()`,'decision form hydrated');
    await wait(`(()=>{const f=${form};const s=f?.querySelector('select');if(!s)return false;if(s.value==='APPROVE'&&!f.querySelector('input[type=checkbox]').checked&&f.querySelector('button[type=submit]').disabled)return true;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'APPROVE');s.dispatchEvent(new Event('change',{bubbles:true}));return false})()`,'approval selection resets prior confirmation');
   }
   await wait(`(()=>{const f=${form};const c=f?.querySelector('input[type=checkbox]');if(!c||c.disabled)return false;if(!c.checked)c.click();return c.checked&&!f.querySelector('button[type=submit]').disabled})()`,'confirm '+label);
   if(label==='Шешімді тіркеу')assert.equal(await evaluate(`(${form}).querySelector('select').value`),'APPROVE','approval must survive React confirmation render');
   await evaluate(`(${form}).querySelector('button[type=submit]').click()`);
   const target=label==='Тексеруді бастау'?'in_review':label==='Шешім қабылдауға өткізу'?'decision':'closed';
   let committed=false;
   for(let i=0;i<120;i++){
    const result=await db.query('SELECT state FROM platform_moderation_cases WHERE id=$1',[caseId]);
    if(result.rows[0]?.state===target){committed=true;break;}await pause(100);
   }
   assert.equal(committed,true,'actual admin browser click must commit '+target);
   await send('Page.reload',{ignoreCache:true});
  }
  await wait(`(()=>{const r=${row};return !!r&&r.innerText.includes('Жабылды')&&!r.querySelector('form')})()`,'closed case has no mutation controls');
 }});
 assert.deepEqual((await db.query('SELECT status::text,revision FROM service_offers WHERE id=$1',[offer])).rows,[{status:'DRAFT',revision:2}]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM professional_offer_review_transitions WHERE case_id=$1',[caseId])).rows[0].n,2);
 assert.deepEqual((await db.query('SELECT decision,offer_revision,actor_staff_id::text FROM professional_offer_moderation_decisions WHERE case_id=$1',[caseId])).rows,[{decision:'APPROVE',offer_revision:2,actor_staff_id:admin.staff}]);
 await admin.revoke();
 assert.equal((await mutate('offer-decision',{offer_id:offer,offer_revision:2,decision:'APPROVE'})).status,404);
 const published=await request(root+'/'+offer+'/publish','POST',{}, {'If-Match':'"2"'});
 assert.equal(published.status,200);
 assert.deepEqual(await published.json(),{code:'UPDATED',id:offer,revision:3,status:'published'});
 assert.deepEqual((await db.query('SELECT status::text,revision FROM service_offers WHERE id=$1',[offer])).rows,[{status:'PUBLISHED',revision:3}]);
 console.log('Three-component corporate moderation and publication PASS');
 // Real Chrome uses the same signed HttpOnly cookie before and after revocation.
 await exerciseRegisteredCreateChromeRetry({base,offer,sealedCookie:sealed.cookie,scheduleScenario:async({send,evaluate,pause})=>{
  await send('Page.navigate',{url:new URL(page,base).href});
  let authorized=false;
  for(let i=0;i<120;i++){
   try{authorized=await evaluate(`document.readyState==='complete'&&document.body.innerText.includes(${JSON.stringify(title+' edited')})`);}catch{}
   if(authorized)break;await pause(100);
  }
  assert.equal(authorized,true,'authorized browser must render published offer');
  await db.query('UPDATE organization_members SET revoked_at=now() WHERE id=$1',[member]);
  await send('Page.reload',{ignoreCache:true});
  let concealed=false;
  for(let i=0;i<120;i++){
   try{concealed=await evaluate(`document.readyState==='complete'&&!!document.body&&!document.body.innerText.includes(${JSON.stringify(title)})&&!document.getElementById(${JSON.stringify('edit-offer-title-'+offer)})&&!!document.querySelector('meta[name="robots"][content*="noindex"]')`);}catch{}
   if(concealed)break;await pause(100);
  }
  assert.equal(concealed,true,'revoked browser must conceal offer and edit control');
 }});
 const revokedPage=await request(page);
 // Next.js streamed notFound may retain HTTP 200; verify rendered denial and no private content.
 assert.ok([200,404].includes(revokedPage.status));
 const revokedHtml=await revokedPage.text();
 assert.ok(!revokedHtml.includes(title)&&!revokedHtml.includes(offer)&&!revokedHtml.includes(token),'revoked membership must not render private offer data');
 assert.match(revokedHtml,/noindex|NEXT_HTTP_ERROR_FALLBACK;404/i,'revoked page must carry not-found evidence');
 assert.equal((await request(root+'/'+offer,'PATCH',{title:'denied'},{'If-Match':'"2"'})).status,404);
 assert.deepEqual((await db.query('SELECT title,revision FROM service_offers WHERE id=$1',[offer])).rows,[{title:title+' edited',revision:3}]);
 console.log('Corporate live BFF creation, replay, edit, publication denial and membership revocation PASS');
}finally{
 try{
  await db.query('DELETE FROM idempotency_records WHERE actor_scope=$1',['org-offer-create:'+user]);
  // Immutable moderation evidence must not be deleted. The isolated CI database is discarded by the runner.
  if(offer&&(await db.query('SELECT 1 FROM professional_offer_moderation_submissions WHERE offer_id=$1',[offer])).rowCount) { /* retain audit fixture until database disposal */ }
  else {
  await db.query('DELETE FROM service_offers WHERE organization_id=$1',[org]);
  await db.query('DELETE FROM organization_members WHERE organization_id=$1',[org]);
  await db.query('DELETE FROM organizations WHERE id=$1',[org]);
  await db.query('DELETE FROM service_definitions WHERE id=$1',[definition]);
  await db.query('DELETE FROM sessions WHERE id=$1',[session]);
  await db.query('DELETE FROM persons WHERE id=$1',[person]);
  await db.query('DELETE FROM users WHERE id=$1',[user]);
  }
 }finally{await db.end();}
}
