import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
assert.equal(process.env.CI,'true');
let profile,browser;
async function cleanupBrowser(){
 if(browser&&browser.exitCode===null&&browser.signalCode===null){
  const exited=new Promise(resolve=>browser.once('exit',resolve));
  browser.kill();await Promise.race([exited,new Promise(resolve=>setTimeout(resolve,2000))]);
  if(browser.exitCode===null&&browser.signalCode===null)browser.kill('SIGKILL');
 }
 if(profile)await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
 browser=undefined;profile=undefined;
}
async function startBrowser(){
 for(let attempt=1;attempt<=2;attempt++){
  profile=await mkdtemp(join(tmpdir(),'services-account-chrome-'));
  let spawnFailed=false;
  browser=spawn(process.env.CHROME_BIN??'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  browser.once('error',()=>{spawnFailed=true;});
  for(let i=0;i<300&&!spawnFailed&&browser.exitCode===null&&browser.signalCode===null;i++){
   try{
    const port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);
    if(Number.isInteger(port)&&port>0&&port<=65535){
     const res=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)});
     if(res.ok){const targets=await res.json();const page=targets.find(x=>x.type==='page'&&typeof x.webSocketDebuggerUrl==='string');if(page)return page.webSocketDebuggerUrl;}
    }
   }catch{/* wait only for browser startup */}
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  console.log('CI Chrome startup attempt',attempt,'exit',browser.exitCode,'signal',browser.signalCode,'spawnFailed',spawnFailed);
  await cleanupBrowser();
 }
 throw Error('Chrome DevTools endpoint unavailable after two isolated startup attempts');
}
const origin='http://127.0.0.1:3014';
let ws;
try{
 ws=new WebSocket(await startBrowser());
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let seq=0;
 const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq;const timer=setTimeout(()=>{ws.removeEventListener('message',receive);reject(Error('Chrome timeout '+method));},10000);
  function receive(event){const r=JSON.parse(event.data);if(r.id!==id)return;clearTimeout(timer);ws.removeEventListener('message',receive);if(r.error)reject(Error(method));else resolve(r.result);}
  ws.addEventListener('message',receive);ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails);return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<300;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,100));}assert.fail(label);};
 const click=async(label)=>assert.equal(await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(label)}&&!x.disabled);if(!b)return false;b.click();return true;})()`),true,label);
 const fill=async(selector,value)=>{assert.equal(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.focus();return true;})()`),true);await send('Input.insertText',{text:value});};
 await send('Page.navigate',{url:origin+'/kk/account/login'});
 await wait('!!document.querySelector("#account-contact")','login rendered');
 await wait(`(()=>{if(document.querySelectorAll('input[type=checkbox]').length===2)return true;const l=[...document.querySelectorAll('label')].find(x=>x.textContent.trim()==='Тіркелу');l?.querySelector('input')?.click();return false;})()`,'signup hydrated');
 await fill('#account-contact','ci-account-'+randomBytes(8).toString('hex')+'@example.org');
 assert.equal(await evaluate(`(()=>{const c=[...document.querySelectorAll('input[type=checkbox]')];if(c.length!==2)return false;c.forEach(x=>{if(!x.checked)x.click();});return true;})()`),true);
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Код алу'&&!x.disabled)`,'consent enabled');
 await click('Код алу');
 await wait('!!document.querySelector("#account-code")','OTP form');
 const otp=JSON.parse(await readFile(join(process.env.RUNNER_TEMP,'services-account-otp.json'),'utf8'));
 assert.equal(otp.purpose,'SIGN_UP');
 await fill('#account-code',otp.code);
 await click('Растау');
 await wait('location.pathname==="/kk/account"&&document.querySelector("h1")?.textContent==="Менің аккаунтым"','authenticated account');
 const cookies=(await send('Network.getCookies',{urls:[origin]})).cookies;
 assert.ok(cookies.some(x=>x.name==='__Host-services_account_web'&&x.httpOnly&&x.secure));
 assert.equal(await evaluate('document.cookie.includes("__Host-services_account_web")'),false);
 // Continue with the same genuinely registered account, never a seeded cookie.
 await send('Page.navigate',{url:origin+'/kk/account/profiles'});
 await wait('!!document.querySelector("#profile-profession:not(:disabled)")','professional creation hydrated');
 const profession=await evaluate(`document.querySelector('#profile-profession option[value]:not([value=""])')?.value`);
 assert.ok(profession,'available profession');
 // Native select keyboard behavior varies in headless Chrome. Use the
 // DOM selection API and dispatch both input and change, retrying after hydration.
 await wait(`(()=>{const e=document.querySelector('#profile-profession');if(!e)return false;const value=${JSON.stringify(profession)};if(e.value===value)return true;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return false;})()`,'profession selection interaction');
 await wait(`document.querySelector('#profile-profession')?.value===${JSON.stringify(profession)}`,'profession selected');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Профиль жасау'&&!x.disabled)`,'profile creation enabled');
 await click('Профиль жасау');
 await wait('!!document.querySelector("input[id^=title-]")','created profile editable');
 const selector=await evaluate(`'#'+document.querySelector('input[id^=title-]').id`);
 await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:2,windowsVirtualKeyCode:65});
 const title='CI professional '+randomBytes(4).toString('hex');
 await send('Input.insertText',{text:title});
 const about="CI professional profile description for approved online services.";
 const aboutSelector=selector.replace('#title-','#about-');
 await fill(aboutSelector,about);
 await wait(`document.querySelector(${JSON.stringify(aboutSelector)})?.value===${JSON.stringify(about)}`,'complete profile description');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Сақтау'&&!x.disabled)`,'profile edit enabled');
 await click('Сақтау');
 await wait(`[...document.querySelectorAll('h2')].some(x=>x.textContent===${JSON.stringify(title)})`,'updated professional title');
 await send('Page.navigate',{url:origin+'/kk/account/profiles'});
 await wait(`[...document.querySelectorAll('h2')].some(x=>x.textContent===${JSON.stringify(title)})`,'persisted professional title');
 // A person may own distinct professions, but cannot recreate an owned one.
 await wait('!!document.querySelector("#profile-profession:not(:disabled)")','second profession form hydrated');
 assert.equal(await evaluate(`[...document.querySelectorAll('#profile-profession option')].some(e=>e.value===${JSON.stringify(profession)})`),false,'owned profession excluded');
 const second=await evaluate(`document.querySelector('#profile-profession option[value]:not([value=""])')?.value`);
 assert.ok(second,'second distinct profession available in catalog fixture');
 assert.notEqual(second,profession);
 await wait(`(()=>{const e=document.querySelector('#profile-profession');if(!e||e.disabled)return false;if(e.value===${JSON.stringify(second)})return true;e.value=${JSON.stringify(second)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return false;})()`,'second profession selected');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Профиль жасау'&&!x.disabled)`,'second profile creation enabled');
 await click('Профиль жасау');
 await wait('document.querySelectorAll("input[id^=title-]").length===2','two distinct professional profiles');
 await send('Page.navigate',{url:origin+'/kk/account/profiles'});
 await wait('document.querySelectorAll("input[id^=title-]").length===2','both profiles persisted');
 assert.equal(await evaluate(`[...document.querySelectorAll('#profile-profession option')].some(e=>[${JSON.stringify(profession)},${JSON.stringify(second)}].includes(e.value))`),false,'both owned professions excluded');
 assert.ok(await evaluate(`[...document.querySelectorAll('h2')].some(x=>x.textContent===${JSON.stringify(title)})`),'first profile unchanged');
 // Preview the edited profile without publishing private draft data.
 const previewPath=await evaluate(`[...document.querySelectorAll('article')].find(a=>a.querySelector('h2')?.textContent===${JSON.stringify(title)})?.querySelector('a[href$="/preview"]')?.getAttribute('href')`);
 assert.match(previewPath??'',new RegExp('^/kk/account/profiles/[0-9a-f-]+/preview$'));
 await send('Network.enable');
 const previewStatuses=[];
 ws.addEventListener('message',event=>{
  const e=JSON.parse(event.data);
  if(e.method==='Network.responseReceived'&&e.params.type==='Document'&&e.params.response.url===origin+previewPath)
   previewStatuses.push(e.params.response.status);
 });
 await send('Page.navigate',{url:origin+previewPath});
 try{await wait('document.querySelector("h1")?.textContent==="Профильді алдын ала көру"','owner preview rendered');}
 catch(error){console.log('CI owner preview diagnostic',JSON.stringify({statuses:previewStatuses,expectedPath:await evaluate('location.pathname.endsWith("/preview")'),headingPresent:await evaluate('!!document.querySelector("h1")')}));throw error;}
 assert.equal(await evaluate(`document.querySelector('section[aria-label="Өңделетін нұсқа"] h3')?.textContent`),title);
 assert.equal(await evaluate(`document.querySelector('section[aria-label="Жарияланған нұсқа"] p')?.textContent`),'Әлі жарияланбаған.');
 // An unapproved draft must not become public even through the real owner UI.
 const publishLabel='Профильді жариялау';
 await wait(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(publishLabel)}&&!b.disabled)`,'publication button available');
 const publicationStatuses=[];
 ws.addEventListener('message',event=>{
  const e=JSON.parse(event.data);
  if(e.method==='Network.responseReceived'&&e.params.response.url===origin+previewPath.replace('/kk/account/profiles/','/api/account/profiles/').replace('/preview','/publish'))
   publicationStatuses.push(e.params.response.status);
 });
 for(let attempt=0;attempt<20&&!publicationStatuses.length;attempt++){
  if(await evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(publishLabel)}&&!b.disabled)`))await click(publishLabel);
  await new Promise(r=>setTimeout(r,500));
 }
 await wait(`document.querySelector('section[aria-label="Жариялау"] [role=status]')?.textContent.includes('жариялауға дайын емес')`,'unapproved publication conflict shown');
 assert.deepEqual(publicationStatuses,[409],'unapproved browser publication must be rejected once');
 await send('Page.navigate',{url:origin+previewPath});
 await wait('document.querySelector("h1")?.textContent==="Профильді алдын ала көру"','preview after rejected publication');
 assert.equal(await evaluate(`document.querySelector('section[aria-label="Жарияланған нұсқа"] p')?.textContent`),'Әлі жарияланбаған.');
 // Approval fixture is restricted to the disposable CI database.
 const database=new URL(process.env.DATABASE_URL??'');
 assert.equal(database.hostname,'127.0.0.1');
 assert.equal(database.pathname,'/services_test');
 const requireBackend=createRequire(new URL('../../../services-back/package.json',import.meta.url));
 const {Client}=requireBackend('pg');
 const db=new Client({connectionString:process.env.DATABASE_URL});
 const profileId=previewPath.split('/')[4];
 const reviewer=randomUUID(),staff=randomUUID(),moderationCase=randomUUID(),approval=randomUUID();
 await db.connect();
 let slug;
 try{
  await db.query('BEGIN');
  const result=await db.query("SELECT id,slug,version,profession_id,about FROM professional_profiles WHERE id=$1 AND title=$2 AND status='DRAFT'",[profileId,title]);
  assert.equal(result.rowCount,1);
  const row=result.rows[0];slug=row.slug;
  assert.equal(row.profession_id,profession);
  assert.equal(row.about,about,'publication fixture must satisfy minimum profile description');
  const definition='10000000-0000-4000-8000-000000000004';
  await db.query('INSERT INTO profession_services(profession_id,service_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[profession,definition]);
  await db.query("INSERT INTO service_offers(id,definition_id,professional_id,title,status,delivery_mode,contacts) VALUES($1,$2,$3,$4,'PUBLISHED','online','{}'::jsonb)",[randomUUID(),definition,profileId,title+' service']);
  await db.query('INSERT INTO users(id) VALUES($1)',[reviewer]);
  await db.query("INSERT INTO platform_admin_staff(id,user_id,role) VALUES($1,$2,'admin')",[staff,reviewer]);
  await db.query("INSERT INTO platform_moderation_cases(id,resource_scope,subject_kind,state) VALUES($1,$2,'professional','closed')",[moderationCase,'professional:'+profileId]);
  await db.query("INSERT INTO professional_moderation_decisions(id,case_id,profile_id,profile_version,actor_staff_id,decision) VALUES($1,$2,$3,$4,$5,'APPROVE')",[approval,moderationCase,profileId,row.version,staff]);
  await db.query('COMMIT');
  // A rejected publication intentionally locks the component until a full reload.
  // Navigating to the identical URL may preserve React state in Chrome.
  await send('Page.reload',{ignoreCache:true});
  await wait(`document.readyState==='complete'&&document.querySelector("h1")?.textContent==="Профильді алдын ала көру"&&[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(publishLabel)}&&!b.disabled)`,'approved profile preview with unlocked publication control');
  for(let attempt=0;attempt<20&&publicationStatuses.length===1;attempt++){
   if(await evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(publishLabel)}&&!b.disabled)`))await click(publishLabel);
   await new Promise(r=>setTimeout(r,500));
  }
  assert.deepEqual(publicationStatuses,[409,201],'only approved version published');
  await wait(`document.querySelector('section[aria-label="Жарияланған нұсқа"] h3')?.textContent===${JSON.stringify(title)}`,'published revision visible');
  const state=await db.query('SELECT status,version,published_version FROM professional_profiles WHERE id=$1',[profileId]);
  assert.equal(state.rows[0].status,'PUBLISHED');
  assert.equal(state.rows[0].version,state.rows[0].published_version);
  assert.equal(state.rows[0].version,row.version+1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM professional_published_revisions WHERE profile_id=$1',[profileId])).rows[0].n,1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM professional_publication_audit WHERE profile_id=$1',[profileId])).rows[0].n,1);
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{await db.end();}
 for(const locale of ['kk','ru']){
  const page=await fetch('http://127.0.0.1:3000/'+locale+'/professionals/'+slug,{signal:AbortSignal.timeout(10000)});
  assert.equal(page.status,200);
  assert.ok((await page.text()).includes(title),'approved profile public in '+locale);
 }
 await send('Page.navigate',{url:origin+'/kk/account'});
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Аккаунттан шығу')`,'account home returned');
 // A full document navigation can expose SSR controls before React attaches.
 // Retry only while the button is idle and no logout failure is reported.
 const logoutStatuses=[];
 await send('Network.enable');
 ws.addEventListener('message',event=>{
  const e=JSON.parse(event.data);
  if(e.method==='Network.responseReceived'){
   const u=new URL(e.params.response.url);
   if(u.origin===origin&&['/api/account/sessions','/api/account/logout'].includes(u.pathname))
    logoutStatuses.push({path:u.pathname,status:e.params.response.status});
  }
 });
 for(let attempt=0;attempt<20;attempt++){
  const state=await evaluate(`(()=>({done:location.pathname==='/kk',alert:!!document.querySelector('[role=alert]'),idle:[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Аккаунттан шығу'&&!x.disabled)}))()`).catch(()=>null);
  if(state?.done||state?.alert||logoutStatuses.some(x=>x.path==='/api/account/logout'))break;
  if(state?.idle)await click('Аккаунттан шығу');
  await new Promise(r=>setTimeout(r,500));
 }
 try{await wait('location.pathname==="/kk"','confirmed logout');}catch(error){console.log('CI logout boundary statuses',JSON.stringify(logoutStatuses));throw error;}

 assert.ok(!(await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'));
 console.log('CI Chrome signup, explicit consent, OTP, account home and logout PASS');
}finally{ws?.close();await cleanupBrowser();}
