import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {issueGuestOtpChallenge,verifyGuestOtpChallenge,GuestOtpUnavailable}
  from '../src/lib/guest-otp-backend.mjs';

const challengeId=randomUUID();
const proof=randomBytes(32).toString('base64url');
const now=Date.parse('2026-11-04T09:00:00.000Z');
const networkProof='v1.'+'a'.repeat(64)+'.'+String(now)+'.'+'b'.repeat(64);
const issue=o=>issueGuestOtpChallenge({
  baseUrl:'https://api.example/v1',production:true,channel:'sms',
  contact:'+77001234567',locale:'kk',networkProof,...o,
});
const verify=o=>verifyGuestOtpChallenge({
  baseUrl:'https://api.example/v1',production:true,
  challengeId,code:'012345',now,...o,
});
function json(value,status=200,headers={}){
  return new Response(JSON.stringify(value),{status,
    headers:{'content-type':'application/json',...headers}});
}
test('issue BFF transport sends bounded OTP input without forwarding browser credentials',async()=>{
  let called=0;
  const actual=await issue({transport:async(url,options)=>{
    called++;
    assert.equal(url,'https://api.example/v1/guest-requests/challenges');
    assert.equal(options.method,'POST');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'manual');
    assert.equal(options.credentials,'omit');
    assert.deepEqual(JSON.parse(options.body),{
      channel:'sms',contact:'+77001234567',locale:'kk',
    });
    assert.deepEqual(Object.keys(options.headers).sort(),
      ['Accept','Content-Type','X-Services-Network-Proof'].sort());
    assert.equal(options.headers['X-Services-Network-Proof'],networkProof);
    assert.ok(options.signal instanceof AbortSignal);
    return json({challenge_id:challengeId},202);
  }});
  assert.deepEqual(actual,{challengeId});
  assert.equal(called,1);
});
test('verify BFF transport returns secret only to server and checks expiry',async()=>{
  const actual=await verify({transport:async(url,options)=>{
    assert.equal(url,'https://api.example/v1/guest-requests/challenges/'+
      challengeId+'/verify');
    assert.deepEqual(JSON.parse(options.body),{code:'012345'});
    assert.equal(options.credentials,'omit');
    return json({guest_capability:proof,
      expires_at:new Date(now+900000).toISOString()});
  }});
  assert.deepEqual(actual,{createCapability:proof,expiresInSeconds:900});
});
test('invalid inputs and insecure URL fail before sending any network request',async()=>{
  let calls=0;
  const transport=async()=>{calls++;return json({challenge_id:challengeId},202);};
  for(const x of [
    {channel:'fax'},{locale:'en'},{contact:'hi\nthere'},
    {contact:'x'.repeat(321)},{baseUrl:'http://api.example/v1'},
    {baseUrl:'https://user:pass@api.example/v1'},
    {baseUrl:'https://api.example/v1?x=1'},
    {baseUrl:'https://api.example/v1/%2e%2e/hidden'},
    {baseUrl:'https://api.example/v1/%61'},
    {baseUrl:'https://api.example/v1//nested'},
    {baseUrl:'https://api.example/v1\\nested'},
    {baseUrl:'https://api.example/v1/./nested'},
    {baseUrl:'https://api.example/v1/a.b'},
  ])await assert.rejects(issue({...x,transport}),GuestOtpUnavailable);
  for(const x of [
    {challengeId:'bad'},{code:'12345'},{code:'x'.repeat(6)},
    {baseUrl:'http://api.example/v1'},
    {baseUrl:'https://api.example/v1/%2f'},
    {baseUrl:'https://api.example/v1//nested'},
  ])await assert.rejects(verify({...x,transport}),GuestOtpUnavailable);
  assert.equal(calls,0);
});
test('issue rejects redirect, missing challenge, extra contact, non-JSON and oversized',async()=>{
  for(const [body,status,headers] of [
    [{challenge_id:challengeId},302,{}],
    [{challenge_id:'bad'},202,{}],
    [{challenge_id:challengeId,code:'private'},202,{}],
    [{challenge_id:challengeId},202,{'content-type':'text/html'}],
    [{challenge_id:challengeId},202,{'content-length':'999999'}],
  ])await assert.rejects(issue({transport:async()=>json(body,status,headers)}),
    GuestOtpUnavailable);
});
test('verify rejects extra secrets, bad/missing proof, expired and long-lived proof',async()=>{
  const good={guest_capability:proof,
    expires_at:new Date(now+900000).toISOString()};
  for(const data of [
    {...good,contact:'+77001234567'},
    {...good,guest_capability:'bad'},
    {...good,expires_at:new Date(now-1000).toISOString()},
    {...good,expires_at:new Date(now+1800000).toISOString()},
    {...good,expires_at:'2026-11-04T09:15:00Z'},
    {...good,expires_at:'2026-11-04T09:15:00.000+00:00'},
    {...good,expires_at:'2026-11-04T14:15:00.000+05:00'},
    {...good,expires_at:'2026-11-04 09:15:00.000Z'},
    {...good,expires_at:'2026-11-04T09:15:00.000z'},
    {expires_at:good.expires_at},
  ])await assert.rejects(verify({transport:async()=>json(data)}),
    GuestOtpUnavailable);
});
test('guest OTP proof requires at least one whole remaining second',async()=>{
  for(const remaining of [0,1,999]){
    await assert.rejects(verify({transport:async()=>json({
      guest_capability:proof,expires_at:new Date(now+remaining).toISOString(),
    })}),GuestOtpUnavailable);
  }
  for(const remaining of [1000,1999]){
    assert.deepEqual(await verify({transport:async()=>json({
      guest_capability:proof,expires_at:new Date(now+remaining).toISOString(),
    })}),{createCapability:proof,expiresInSeconds:1});
  }
});
test('guest OTP TTL accounts for elapsed network time and rejects clock rollback',async()=>{
  for(const [elapsed,remaining] of [[2500,10000],[4500,5000],[5000,5000],[-1,10000]]){
    let time=now;
    const pending=verify({now:undefined,clock:()=>time,transport:async()=>{
      time+=elapsed;
      return json({guest_capability:proof,expires_at:new Date(now+remaining).toISOString()});
    }});
    if(elapsed<0||remaining-elapsed<1000)await assert.rejects(pending,GuestOtpUnavailable);
    else assert.deepEqual(await pending,{createCapability:proof,expiresInSeconds:Math.floor((remaining-elapsed)/1000)});
  }
});
test('OTP issue and verify stop oversized streams without buffering unlimited bytes',async()=>{
  for(const invoke of [issue,verify]){
    let produced=0;
    let cancelled=false;
    const stream=new ReadableStream({
      pull(controller){
        produced++;
        controller.enqueue(new Uint8Array(1024).fill(120));
      },
      cancel(){cancelled=true;},
    });
    await assert.rejects(invoke({transport:async()=>new Response(stream,{
      status:invoke===issue?202:200,
      headers:{'content-type':'application/json'},
    })}),GuestOtpUnavailable);
    assert.equal(cancelled,true,'oversized upstream body must be cancelled');
    assert.ok(produced<=4,'must stop reading after 2048 bytes');
  }
});

test('OTP streaming parser accepts valid one-byte UTF-8 chunks',async()=>{
  const payload=JSON.stringify({challenge_id:challengeId});
  const encoded=new TextEncoder().encode(payload);
  let i=0;
  const stream=new ReadableStream({
    pull(controller){
      if(i<encoded.byteLength)controller.enqueue(encoded.subarray(i,i++ +1));
      else controller.close();
    },
  });
  const result=await issue({transport:async()=>new Response(stream,{
    status:202,headers:{'content-type':'application/json'},
  })});
  assert.equal(result.challengeId,challengeId);
});

test('provider errors never expose contact, code or bearer secrets',async()=>{
  for(const p of [
    issue({transport:async()=>{throw new Error('secret +77001234567');}}),
    verify({transport:async()=>{throw new Error('secret 012345 '+proof);}}),
  ])await assert.rejects(p,(e)=>{
    assert.ok(e instanceof GuestOtpUnavailable);
    assert.equal(e.message.includes('012345'),false);
    assert.equal(e.message.includes('7700'),false);
    assert.equal(e.message.includes(proof),false);
    return true;
  });
});
test('transport remains disconnected from public Next.js offer route',()=>{
  const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
  assert.doesNotMatch(read('app/[locale]/services/[id]/page.tsx'),
    /guest-otp-backend|issueGuestOtpChallenge|verifyGuestOtpChallenge/);
});

test('issue fails closed without a well-formed trusted ingress network proof',async()=>{
  for(const bad of [undefined,null,'','v1.short','v2.'+'a'.repeat(64)+'.1.'+'b'.repeat(64)]){
    let called=0;
    await assert.rejects(issue({networkProof:bad,transport:async()=>{called++;return json({challenge_id:challengeId},202);}}),GuestOtpUnavailable);
    assert.equal(called,0);
  }
});
