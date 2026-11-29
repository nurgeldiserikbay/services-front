import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
assert.equal(process.env.CI,'true');
const profile=await mkdtemp(join(tmpdir(),'services-account-chrome-'));
const browser=spawn(process.env.CHROME_BIN??'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const origin='http://127.0.0.1:3014';
let ws;
try{
 let port;
 for(let i=0;i<200&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{}if(!port)await new Promise(r=>setTimeout(r,100));}
 assert.ok(port);
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let seq=0;
 const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq;const timer=setTimeout(()=>{ws.removeEventListener('message',receive);reject(Error('Chrome timeout '+method));},10000);
  function receive(event){const r=JSON.parse(event.data);if(r.id!==id)return;clearTimeout(timer);ws.removeEventListener('message',receive);if(r.error)reject(Error(method));else resolve(r.result);}
  ws.addEventListener('message',receive);ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails);return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<150;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,100));}assert.fail(label);};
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
 await click('Аккаунттан шығу');
 await wait('location.pathname==="/kk"','confirmed logout');
 assert.ok(!(await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'));
 console.log('CI Chrome signup, explicit consent, OTP, account home and logout PASS');
}finally{ws?.close();browser.kill();await new Promise(r=>setTimeout(r,300));await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
