const BEARER=/^[A-Za-z0-9_-]{43}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES=16384;
export class AccountSessionTransportUnavailable extends Error {
 constructor(){super('Account session transport unavailable');}
}
/** The backend no longer accepts this session (revoked, expired or unknown). */
export class AccountSessionUnauthorized extends AccountSessionTransportUnavailable {}
function endpoint(baseUrl,production,path){
 if(typeof baseUrl!=='string'||baseUrl.length>500)throw new AccountSessionTransportUnavailable();
 try{
  const u=new URL(baseUrl);
  if(!['https:','http:'].includes(u.protocol)||(production&&u.protocol!=='https:')||
   u.username||u.password||u.search||u.hash||
   !/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?\/?$/.test(u.pathname)||
   baseUrl.includes('\\')||baseUrl.includes('%')||
   /\/\.{1,2}(?:\/|$)/.test(baseUrl))throw new Error('invalid_url');
  u.pathname=u.pathname.replace(/\/$/,'')+path;
  return u.toString();
 }catch{throw new AccountSessionTransportUnavailable();}
}
function headers(token){
 if(typeof token!=='string'||!BEARER.test(token))throw new AccountSessionTransportUnavailable();
 return {Authorization:'Bearer '+token,Accept:'application/json'};
}
async function readBoundedJson(response,maxBytes=MAX_BYTES){
 if(!response.body)throw new AccountSessionTransportUnavailable();
 const reader=response.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0;
 let text='';
 let complete=false;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done){complete=true;break;}
   if(!(value instanceof Uint8Array))throw new AccountSessionTransportUnavailable();
   bytes+=value.byteLength;
   if(bytes>maxBytes)throw new AccountSessionTransportUnavailable();
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  return JSON.parse(text);
 }finally{
  if(!complete)await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
function validUtcDate(value){
 return typeof value==='string'&&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
}
function validateList(payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||
  Object.keys(payload).sort().join(',')!=='items'||!Array.isArray(payload.items)||
  payload.items.length>50)throw new AccountSessionTransportUnavailable();
 const seen=new Set();
 return {items:payload.items.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||
    Object.keys(row).sort().join(',')!=='current,deviceLabel,expiresAt,id,lastUsedAt'||
    typeof row.id!=='string'||!UUID.test(row.id)||seen.has(row.id.toLowerCase())||
    !(row.deviceLabel===null||(typeof row.deviceLabel==='string'&&row.deviceLabel.length<=120))||
    !(row.lastUsedAt===null||validUtcDate(row.lastUsedAt))||
    !validUtcDate(row.expiresAt)||
    typeof row.current!=='boolean')throw new AccountSessionTransportUnavailable();
  seen.add(row.id.toLowerCase());
  return {id:row.id,deviceLabel:row.deviceLabel,lastUsedAt:row.lastUsedAt,
    expiresAt:row.expiresAt,current:row.current};
 })};
}
/** Never return Authorization or raw backend body to a browser. */
export async function listBackendAccountSessions({
 baseUrl,production=true,accountBearer,transport=fetch,
}){
 try{
  const response=await transport(endpoint(baseUrl,production,'/auth/sessions'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===401)throw new AccountSessionUnauthorized();
  if(response.status!==200||
    !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??''))
   throw new AccountSessionTransportUnavailable();
  const length=response.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))
   throw new AccountSessionTransportUnavailable();
  return validateList(await readBoundedJson(response));
 }catch(error){
  if(error instanceof AccountSessionUnauthorized)throw error;
  throw new AccountSessionTransportUnavailable();
 }
}
export async function revokeBackendAccountSession({
 baseUrl,production=true,accountBearer,transport=fetch,
}){
 try{
  const response=await transport(endpoint(baseUrl,production,'/auth/logout'),{
   method:'POST',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status!==204)throw new AccountSessionTransportUnavailable();
  return true;
 }catch{throw new AccountSessionTransportUnavailable();}
}

/**
 * Server-only authenticated remote logout. Never send a browser-supplied
 * bearer or user ID. Accept only 204, reject all redirects and response bodies.
 */
export async function revokeBackendAccountSessionById({
 baseUrl,production=true,accountBearer,sessionId,transport=fetch,
}){
 if(typeof sessionId!=='string'||!UUID.test(sessionId))
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,
   '/auth/sessions/'+sessionId.toLowerCase()),{
   method:'DELETE',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status!==204)throw new AccountSessionTransportUnavailable();
  return true;
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Read only the authenticated identity summary. No client-selected IDs. */
export async function readBackendAccountMe({
 baseUrl,production=true,accountBearer,transport=fetch,
}){
 try{
  const response=await transport(endpoint(baseUrl,production,'/me'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const payload=await readBoundedJson(response);
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||
   Object.keys(payload).sort().join(',')!=='person_id,user_id'||
   typeof payload.user_id!=='string'||!UUID.test(payload.user_id)||
   typeof payload.person_id!=='string'||!UUID.test(payload.person_id))
   throw new AccountSessionTransportUnavailable();
  return {user_id:payload.user_id,person_id:payload.person_id};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Read-only owner inventory; never forward a browser-selected bearer. */
export async function listBackendProfessionalProfiles({baseUrl,production=true,accountBearer,transport=fetch}){
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',
   redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const rows=await readBoundedJson(response);
  if(!Array.isArray(rows)||rows.length>100)throw new AccountSessionTransportUnavailable();
  const seen=new Set();
  return rows.map(row=>{
   if(!row||typeof row!=='object'||Array.isArray(row)||
    Object.keys(row).sort().join(',')!=='about,id,lifecycle_status,offers,profession_id,slug,title,version'||
    typeof row.id!=='string'||!UUID.test(row.id)||seen.has(row.id.toLowerCase())||
    typeof row.profession_id!=='string'||!UUID.test(row.profession_id)||
    !['draft','published','paused','archived'].includes(row.lifecycle_status)||
    typeof row.slug!=='string'||! /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/.test(row.slug)||
    !(row.title===null||(typeof row.title==='string'&&Array.from(row.title).length<=180))||
    !(row.about===null||(typeof row.about==='string'&&Array.from(row.about).length<=3000))||
    !Number.isSafeInteger(row.version)||row.version<1||row.version>2147483647||
    !Array.isArray(row.offers)||row.offers.length>100)
    throw new AccountSessionTransportUnavailable();
   seen.add(row.id.toLowerCase());
   const offers=row.offers.map(o=>{
    if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).sort().join(',')!=='delivery_mode,id,price_label,title'||
     typeof o.id!=='string'||!UUID.test(o.id)||typeof o.title!=='string'||Array.from(o.title).length>200||
     !['at_location','at_customer','online','hybrid'].includes(o.delivery_mode)||
     !(o.price_label===null||(typeof o.price_label==='string'&&Array.from(o.price_label).length<=160)))
     throw new AccountSessionTransportUnavailable();
    return {id:o.id,title:o.title,delivery_mode:o.delivery_mode,price_label:o.price_label};
   });
   return {id:row.id,profession_id:row.profession_id,lifecycle_status:row.lifecycle_status,slug:row.slug,title:row.title,about:row.about,version:row.version,offers};
  });
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Creation response is a minimal draft receipt; no raw backend error is forwarded. */
export async function createBackendProfessionalProfile({baseUrl,production=true,accountBearer,professionId,idempotencyKey,transport=fetch}){
 if(typeof professionId!=='string'||!UUID.test(professionId)||typeof idempotencyKey!=='string'||!UUID.test(idempotencyKey))
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
   body:JSON.stringify({profession_id:professionId.toLowerCase()}),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  const cache=response.headers.get('cache-control')??'';
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,lifecycle_status,offers,profession_id,slug,title'||
   typeof row.id!=='string'||!UUID.test(row.id)||row.profession_id!==professionId.toLowerCase()||
   row.lifecycle_status!=='draft'||row.title!==null||row.slug!=='pro-'+row.id||
   !Array.isArray(row.offers)||row.offers.length!==0)throw new AccountSessionTransportUnavailable();
  return 'created';
 }catch{throw new AccountSessionTransportUnavailable();}
}

export function validProfessionalEdit(body){
 return !!body&&typeof body==='object'&&!Array.isArray(body)&&
 Object.keys(body).length>0&&Object.keys(body).every(k=>['title','about'].includes(k)&&typeof body[k]==='string'&&!body[k].includes('\0')&&Array.from(body[k]).length<=(k==='title'?180:3000));
}
export async function updateBackendProfessionalProfile({baseUrl,production=true,accountBearer,id,version,body,transport=fetch}){
 if(typeof id!=='string'||!UUID.test(id)||!Number.isSafeInteger(version)||version<1||version>=2147483647||!validProfessionalEdit(body))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id.toLowerCase()),{
   method:'PATCH',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+version+'"'},body:JSON.stringify(body),
   cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  const cache=response.headers.get('cache-control')??'';
  if(response.status!==200||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)){
   if(response.body)void response.body.cancel().catch(()=>{});throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='about,id,lifecycle_status,offers,profession_id,slug,title,version'||row.id!==id.toLowerCase()||row.version!==version+1||
   Object.keys(body).some(k=>row[k]!==body[k]))throw new AccountSessionTransportUnavailable();
  return 'updated';
 }catch{throw new AccountSessionTransportUnavailable();}
}


/** Private owner preview: reject redirects, public caching and arbitrary fields. */
export async function readBackendProfessionalProfilePreview({
 baseUrl,production=true,accountBearer,profileId,transport=fetch,
}){
 if(typeof profileId!=='string'||!UUID.test(profileId))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,
   '/me/professional-profiles/'+profileId.toLowerCase()+'/preview'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const value=await readBoundedJson(response);
  const fields=['id','slug','profession_id','lifecycle_status','draft','published'];
  const validText=(value,max)=>value===null||(typeof value==='string'&&
   !value.includes('\0')&&Array.from(value).length<=max);
  const validRevision=(revision)=>revision&&typeof revision==='object'&&!Array.isArray(revision)&&
   Object.keys(revision).sort().join(',')==='about,title,version'&&
   validText(revision.title,180)&&validText(revision.about,3000)&&
   Number.isSafeInteger(revision.version)&&revision.version>=1&&revision.version<2147483647;
  if(!value||typeof value!=='object'||Array.isArray(value)||
   Object.keys(value).sort().join(',')!==fields.sort().join(',')||
   value.id!==profileId.toLowerCase()||
   typeof value.profession_id!=='string'||!UUID.test(value.profession_id)||
   typeof value.slug!=='string'||!/^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/.test(value.slug)||
   !['draft','published','paused','archived'].includes(value.lifecycle_status)||
   !validRevision(value.draft)||
   !(value.published===null||validRevision(value.published))||
   (value.published!==null&&value.published.version>value.draft.version))
   throw new AccountSessionTransportUnavailable();
  return {
   id:value.id,slug:value.slug,profession_id:value.profession_id,
   lifecycle_status:value.lifecycle_status,
   draft:{title:value.draft.title,about:value.draft.about,version:value.draft.version},
   published:value.published===null?null:{
    title:value.published.title,about:value.published.about,version:value.published.version,
   },
  };
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Strict publication receipt; never pass backend error details to the browser. */
export async function publishBackendProfessionalProfile({baseUrl,production=true,accountBearer,id,version,transport=fetch}){
 if(typeof id!=='string'||!UUID.test(id)||!Number.isSafeInteger(version)||version<1||version>=2147483646)
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id.toLowerCase()+'/publish'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+version+'"'},
   body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,lifecycle_status,published_version,version'||
   row.id!==id.toLowerCase()||row.lifecycle_status!=='published'||row.version!==version+1||row.published_version!==row.version)
   throw new AccountSessionTransportUnavailable();
  return 'published';
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Owner submits the current profile version for first-instance moderation. */
export async function submitBackendProfessionalProfileModeration({baseUrl,production=true,accountBearer,id,version,transport=fetch}){
 if(typeof id!=='string'||!UUID.test(id)||!Number.isSafeInteger(version)||version<1||version>=2147483646)
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id.toLowerCase()+'/submit-moderation'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+version+'"'},
   body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  const cache=response.headers.get('cache-control')??'';
  if(response.status!==201||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='case_id,profile_id,profile_version,state'||
   row.profile_id!==id.toLowerCase()||row.profile_version!==version||row.state!=='decision'||
   typeof row.case_id!=='string'||!UUID.test(row.case_id))
   throw new AccountSessionTransportUnavailable();
  return 'submitted';
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Owner-only rejected decision lookup; an advisory read, not authorization. */
export async function readBackendAppealableProfileRejection({baseUrl,production=true,accountBearer,id,transport=fetch}){
 if(typeof id!=='string'||!UUID.test(id))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id.toLowerCase()+'/appealable-rejection'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>512)))throw new AccountSessionTransportUnavailable();
  const row=await readBoundedJson(response);
  if(row===null)return null;
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).sort().join(',')!=='decision_id,profile_id,profile_version'||
   row.profile_id!==id.toLowerCase()||typeof row.decision_id!=='string'||!UUID.test(row.decision_id)||
   !Number.isSafeInteger(row.profile_version)||row.profile_version<1||row.profile_version>2147483646)
   throw new AccountSessionTransportUnavailable();
  return {decision_id:row.decision_id,profile_id:row.profile_id,profile_version:row.profile_version};
 }catch{throw new AccountSessionTransportUnavailable();}
}
/** The backend validates owner, exact REJECT evidence and version again. */
export async function requestBackendProfessionalProfileAppeal({baseUrl,production=true,accountBearer,id,version,decisionId,transport=fetch}){
 if(typeof id!=='string'||!UUID.test(id)||typeof decisionId!=='string'||!UUID.test(decisionId)||
  !Number.isSafeInteger(version)||version<1||version>2147483646)throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id.toLowerCase()+'/appeals'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+version+'"'},
   body:JSON.stringify({decision_id:decisionId.toLowerCase()}),
   cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>512)))throw new AccountSessionTransportUnavailable();
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).sort().join(',')!=='case_id,profile_id,profile_version,state'||
   row.profile_id!==id.toLowerCase()||row.profile_version!==version||row.state!=='appeal'||
   typeof row.case_id!=='string'||!UUID.test(row.case_id))throw new AccountSessionTransportUnavailable();
  return 'submitted';
 }catch{throw new AccountSessionTransportUnavailable();}
}

/**
 * Registered customer completion transport. The bearer comes exclusively from
 * the server-side sealed account session; no browser-supplied account ID.
 * A timed-out request has an unknown outcome: clients must refresh status,
 * never blindly assert completion or retry at a new version.
 */
export async function completeBackendCustomerRequest({
 baseUrl,production=true,accountBearer,requestId,version,transport=fetch,
}){
 if(typeof requestId!=='string'||!UUID.test(requestId)||
  !Number.isSafeInteger(version)||version<1||version>2147483646)
  throw new AccountSessionTransportUnavailable();
 const id=requestId.toLowerCase();
 try{
  const response=await transport(endpoint(baseUrl,production,
   '/account/requests/'+id+'/complete'),{
   method:'POST',
   headers:{...headers(accountBearer),'Content-Type':'application/json',
    'If-Match':'"'+version+'"'},
   body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',
   signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:'conflict'};
  }
  if(response.status===404){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:'not_found'};
  }
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
    response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||
    Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const payload=await readBoundedJson(response);
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||
   Object.keys(payload).sort().join(',')!=='id,state,version'||
   payload.id!==id||payload.state!=='completed'||payload.version!==version+1)
   throw new AccountSessionTransportUnavailable();
  return {kind:'completed',id,version:payload.version};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Registered customer request inventory: no seller/contact/private notes. */
export async function listBackendCustomerRequests({
 baseUrl,production=true,accountBearer,cursor=null,transport=fetch,
}){
 if(cursor!==null&&(typeof cursor!=='string'||cursor.length===0||
  cursor.length>180||!/^[A-Za-z0-9_-]+$/.test(cursor)))
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,
    '/account/requests')+(cursor?'?cursor='+encodeURIComponent(cursor):''),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',
   credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  const length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
    response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||
    Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).sort().join(',')!=='items,next_cursor'||
   !Array.isArray(row.items)||row.items.length>20||
   !(row.next_cursor===null||(typeof row.next_cursor==='string'&&
    /^[A-Za-z0-9_-]{1,180}$/.test(row.next_cursor))))
   throw new AccountSessionTransportUnavailable();
  const states=new Set(['pending','accepted','declined',
   'cancelled_by_customer','cancelled_by_provider','cancelled_mutual',
   'completed','expired']);
  const seen=new Set();
  const items=row.items.map(x=>{
   if(!x||typeof x!=='object'||Array.isArray(x)||
    Object.keys(x).sort().join(',')!=='created_at,id,state,version'||
    typeof x.id!=='string'||!UUID.test(x.id)||x.id!==x.id.toLowerCase()||
    seen.has(x.id)||!states.has(x.state)||
    !Number.isSafeInteger(x.version)||x.version<1||
    !validUtcDate(x.created_at))
    throw new AccountSessionTransportUnavailable();
   seen.add(x.id);
   return {id:x.id,state:x.state,version:x.version,created_at:x.created_at};
  });
  return {items,next_cursor:row.next_cursor};
 }catch{throw new AccountSessionTransportUnavailable();}
}

function scheduleHeaders(accountBearer,guestCapability){
 if(guestCapability===undefined)return headers(accountBearer);
 if(accountBearer!==undefined||typeof guestCapability!=='string'||!BEARER.test(guestCapability))
  throw new AccountSessionTransportUnavailable();
 return {'Guest-Capability':guestCapability,Accept:'application/json'};
}

/** Server-side account schedule transport. Not a browser route or release switch. */
export async function mutateBackendAccountSchedule({
 baseUrl,production=true,accountBearer,guestCapability,requestId,version,key,action,proposalId,body,transport=fetch,
}){
 const propose=action==='propose';
 if(!['propose','confirm','decline'].includes(action)||
  typeof requestId!=='string'||!UUID.test(requestId)||
  !Number.isSafeInteger(version)||version<1||version>2147483646||
  typeof key!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_-]{15,127}$/.test(key)||
  (propose?proposalId!==undefined:(typeof proposalId!=='string'||!UUID.test(proposalId)))||
  (!propose&&body!==undefined))
  throw new AccountSessionTransportUnavailable();
 const id=requestId.toLowerCase(),pid=propose?undefined:proposalId.toLowerCase();
 if(propose&&(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).sort().join(',')!=='end_at,local_start_at,start_at,timezone,utc_offset_seconds'||
  !validUtcDate(body.start_at)||!validUtcDate(body.end_at)||Date.parse(body.end_at)<=Date.parse(body.start_at)||
  typeof body.timezone!=='string'||! /^[A-Za-z0-9_+/-]{1,64}$/.test(body.timezone)||
  typeof body.local_start_at!=='string'||! /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(body.local_start_at)||
  !Number.isSafeInteger(body.utc_offset_seconds)||Math.abs(body.utc_offset_seconds)>50400))
  throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,
   '/requests/'+id+'/schedule-proposals'+(propose?'':'/'+pid+'/'+action)),{
   method:'POST',headers:{...scheduleHeaders(accountBearer,guestCapability),'Content-Type':'application/json',
    'If-Match':'"'+version+'"','Idempotency-Key':key},
   body:JSON.stringify(propose?body:{}),cache:'no-store',credentials:'omit',
   redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==(propose?201:200)||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  const fields=['id','request_id','revision','status','initiator','start_at','end_at','timezone','request_version','replayed'];
  if(action==='confirm')fields.push('confirmed_at','cancellation_deadline_at');
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!==fields.sort().join(',')||
   typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||
   (!propose&&row.id!==pid)||row.request_id!==id||row.request_version!==version+1||
   row.status!==({propose:'proposed',confirm:'confirmed',decline:'declined'})[action]||
   !['customer','seller'].includes(row.initiator)||typeof row.replayed!=='boolean'||
   !Number.isSafeInteger(row.revision)||row.revision<1||
   !validUtcDate(row.start_at)||!validUtcDate(row.end_at)||Date.parse(row.end_at)<=Date.parse(row.start_at)||
   typeof row.timezone!=='string'||! /^[A-Za-z0-9_+/-]{1,64}$/.test(row.timezone)||
   (propose&&(row.start_at!==body.start_at||row.end_at!==body.end_at||row.timezone!==body.timezone))||
   (action==='confirm'&&(!validUtcDate(row.confirmed_at)||!validUtcDate(row.cancellation_deadline_at)||
    Date.parse(row.confirmed_at)>=Date.parse(row.start_at)||Date.parse(row.cancellation_deadline_at)>Date.parse(row.start_at))))
   throw new AccountSessionTransportUnavailable();
  if(guestCapability!==undefined&&row.initiator!==(propose?'customer':'seller'))throw new AccountSessionTransportUnavailable();
  return {kind:'ok',receipt:row};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Minimal participant-only active proposal view, never trust a foreign ID. */
export async function readBackendActiveSchedule({
 baseUrl,production=true,accountBearer,guestCapability,requestId,transport=fetch,
}){
 if(typeof requestId!=='string'||!UUID.test(requestId))throw new AccountSessionTransportUnavailable();
 const id=requestId.toLowerCase();
 try{
  const response=await transport(endpoint(baseUrl,production,'/requests/'+id+'/schedule-proposals/active'),{
   method:'GET',headers:scheduleHeaders(accountBearer,guestCapability),cache:'no-store',credentials:'omit',
   redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).sort().join(',')!=='actor,can_propose,proposal,request_id,request_version'||
   row.request_id!==id||!Number.isSafeInteger(row.request_version)||row.request_version<1||
   row.request_version>2147483647||!['customer','seller'].includes(row.actor)||
   typeof row.can_propose!=='boolean')throw new AccountSessionTransportUnavailable();
  const p=row.proposal;
  if(p!==null&&(!p||typeof p!=='object'||Array.isArray(p)||
   Object.keys(p).sort().join(',')!=='can_resolve,end_at,id,initiator,revision,start_at,timezone'||
   typeof p.id!=='string'||!UUID.test(p.id)||p.id!==p.id.toLowerCase()||
   !Number.isSafeInteger(p.revision)||p.revision<1||!['customer','seller'].includes(p.initiator)||
   typeof p.can_resolve!=='boolean'||p.can_resolve!==(row.can_propose&&p.initiator!==row.actor)||
   !validUtcDate(p.start_at)||!validUtcDate(p.end_at)||Date.parse(p.end_at)<=Date.parse(p.start_at)||
   typeof p.timezone!=='string'||! /^[A-Za-z0-9_+/-]{1,64}$/.test(p.timezone)))
   throw new AccountSessionTransportUnavailable();
  if(guestCapability!==undefined&&row.actor!=='customer')throw new AccountSessionTransportUnavailable();
  return row;
 }catch{throw new AccountSessionTransportUnavailable();}
}

const OFFER_DELIVERY_MODES=['online','at_location','at_customer','hybrid'];
/** Online is the default and carries no city; in-person modes need a city id. Returns the extra body fields or null when invalid. */
export function offerDeliveryFields(deliveryMode,cityId){
 if(deliveryMode===undefined||deliveryMode===null||deliveryMode==='online')return cityId===undefined||cityId===null?{}:null;
 if(!OFFER_DELIVERY_MODES.includes(deliveryMode)||typeof cityId!=='string'||!UUID.test(cityId))return null;
 return {delivery_mode:deliveryMode,city_id:cityId.toLowerCase()};
}

/** Personal draft creation: strict receipt, no browser bearer forwarding. */
export async function createBackendProfessionalOffer({baseUrl,production=true,accountBearer,profileId,definitionId,title,idempotencyKey,deliveryMode,cityId,transport=fetch}){
 if(![profileId,definitionId,idempotencyKey].every(x=>typeof x==='string'&&UUID.test(x))||
    typeof title!=='string'||title.trim().length<3||title.trim().length>200||/[\u0000-\u001f\u007f]/.test(title))
  throw new AccountSessionTransportUnavailable();
 const delivery=offerDeliveryFields(deliveryMode,cityId);
 if(!delivery)throw new AccountSessionTransportUnavailable();
 const id=profileId.toLowerCase(),definition=definitionId.toLowerCase(),name=title.trim();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+id+'/offers'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
   body:JSON.stringify({definition_id:definition,title:name,...delivery}),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,id,professional_id,revision,status,title'||
   typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||
   row.professional_id!==id||row.definition_id!==definition||row.title!==name||row.status!=='draft'||row.revision!==1)
   throw new AccountSessionTransportUnavailable();
  return {kind:'created',id:row.id};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Private, bounded owner inventory. Never reuse the public offer model. */
export async function listBackendProfessionalOffers({baseUrl,production=true,accountBearer,profileId,cursor=null,transport=fetch}){
 if(typeof profileId!=='string'||!UUID.test(profileId)||(cursor!==null&&(typeof cursor!=='string'||!UUID.test(cursor))))throw new AccountSessionTransportUnavailable();
 const before=cursor?.toLowerCase()??null;
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers')+(before?'?cursor='+before:''),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const page=await readBoundedJson(response);
  if(!page||typeof page!=='object'||Array.isArray(page)||Object.keys(page).sort().join(',')!=='items,next_cursor'||!Array.isArray(page.items)||page.items.length>20)throw new AccountSessionTransportUnavailable();
  let previous=before;
  for(const row of page.items){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,delivery_mode,id,price_label,revision,status,title'||
    typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||(previous!==null&&row.id<=previous)||
    typeof row.definition_id!=='string'||!UUID.test(row.definition_id)||
    typeof row.title!=='string'||row.title.length>200||!['draft','published','paused','archived'].includes(row.status)||
    !Number.isSafeInteger(row.revision)||row.revision<1||row.revision>2147483647||
    !['online','at_location','at_customer','hybrid'].includes(row.delivery_mode)||
    !(row.price_label===null||(typeof row.price_label==='string'&&row.price_label.length<=160)))throw new AccountSessionTransportUnavailable();
   previous=row.id;
  }
  if(page.next_cursor!==null&&(page.items.length!==20||page.next_cursor!==previous))throw new AccountSessionTransportUnavailable();
  return page;
 }catch{throw new AccountSessionTransportUnavailable();}
}

export function validDraftOfferEdit(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.getPrototypeOf(body)!==Object.prototype)return false;
 const keys=Reflect.ownKeys(body),fields=Object.getOwnPropertyDescriptors(body);
 if(!keys.length||keys.some(k=>typeof k!=='string'||!['title','price_label'].includes(k))||Object.values(fields).some(d=>!d.enumerable||!Object.hasOwn(d,'value')))return false;
 const valid=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
 return (!fields.title||valid(fields.title.value,3,200))&&(!fields.price_label||fields.price_label.value===null||valid(fields.price_label.value,1,160));
}
export async function updateBackendProfessionalOffer({baseUrl,production=true,accountBearer,profileId,offerId,revision,body,transport=fetch}){
 if(![profileId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!validDraftOfferEdit(body))throw new AccountSessionTransportUnavailable();
 const edit={};
 if(Object.hasOwn(body,'title'))edit.title=body.title.trim();
 if(Object.hasOwn(body,'price_label'))edit.price_label=body.price_label===null?null:body.price_label.trim();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers/'+offerId.toLowerCase()),{
   method:'PATCH',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify(edit),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
    !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,delivery_mode,id,price_label,revision,status,title'||
    row.id!==offerId.toLowerCase()||row.revision!==revision+1||!['draft','paused'].includes(row.status)||typeof row.definition_id!=='string'||!UUID.test(row.definition_id)||
    typeof row.title!=='string'||row.title.length>200||!['online','at_location','at_customer','hybrid'].includes(row.delivery_mode)||
    !(row.price_label===null||(typeof row.price_label==='string'&&row.price_label.length<=160))||
    (Object.hasOwn(edit,'title')&&row.title!==edit.title)||(Object.hasOwn(edit,'price_label')&&row.price_label!==edit.price_label))throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Withdraw only the specified owned offer, with a version-bound receipt. */
export async function withdrawBackendProfessionalOffer({baseUrl,production=true,accountBearer,profileId,offerId,revision,action,transport=fetch}){
 if(![profileId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!['pause','archive'].includes(action))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/'+action),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,revision,status'||row.id!==offerId.toLowerCase()||row.revision!==revision+1||row.status!==(action==='pause'?'paused':'archived'))throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision,status:row.status};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Activate only the specified owned offer, with a version-bound receipt. */
export async function activateBackendProfessionalOffer({baseUrl,production=true,accountBearer,profileId,offerId,revision,action,transport=fetch}){
 if(![profileId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!['publish','resume'].includes(action))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/'+action),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,revision,status'||row.id!==offerId.toLowerCase()||row.revision!==revision+1||row.status!=='published')throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision,status:row.status};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Submit only the specified owned revision for moderation. */
export async function submitBackendOfferModeration({baseUrl,production=true,accountBearer,profileId,offerId,revision,transport=fetch}){
 if(![profileId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647)throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/submit-moderation'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='case_id,offer_id,offer_revision,state'||typeof row.case_id!=='string'||!UUID.test(row.case_id)||row.offer_id!==offerId.toLowerCase()||row.offer_revision!==revision||!['triage','in_review','decision'].includes(row.state))throw new AccountSessionTransportUnavailable();
  return {kind:'submitted',receipt:row};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Private current moderation projection; never infer approval from a submission. */
export async function readBackendOfferModerationStatus({baseUrl,production=true,accountBearer,profileId,offerId,transport=fetch}){
 if(![profileId,offerId].every(x=>typeof x==='string'&&UUID.test(x)))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/professional-profiles/'+profileId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/moderation-status'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='offer_id,offer_revision,state'||row.offer_id!==offerId.toLowerCase()||!Number.isSafeInteger(row.offer_revision)||row.offer_revision<1||row.offer_revision>2147483647||!['not_submitted','pending','approved','rejected','closed_without_decision','stale_pending'].includes(row.state))throw new AccountSessionTransportUnavailable();
  return row;
 }catch{throw new AccountSessionTransportUnavailable();}
}

export async function createBackendOrganizationOffer({baseUrl,production=true,accountBearer,organizationId,definitionId,title,idempotencyKey,deliveryMode,cityId,transport=fetch}){
 if(![organizationId,definitionId,idempotencyKey].every(x=>typeof x==='string'&&UUID.test(x))||
    typeof title!=='string'||title.trim().length<3||title.trim().length>200||/[\u0000-\u001f\u007f]/.test(title))
  throw new AccountSessionTransportUnavailable();
 const delivery=offerDeliveryFields(deliveryMode,cityId);
 if(!delivery)throw new AccountSessionTransportUnavailable();
 const id=organizationId.toLowerCase(),definition=definitionId.toLowerCase(),name=title.trim();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+id+'/offers'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
   body:JSON.stringify({definition_id:definition,title:name,...delivery}),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,id,organization_id,revision,status,title'||
   typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||
   row.organization_id!==id||row.definition_id!==definition||row.title!==name||row.status!=='draft'||row.revision!==1)
   throw new AccountSessionTransportUnavailable();
  return {kind:'created',id:row.id};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Private, bounded owner inventory. Never reuse the public offer model. */
export async function listBackendOrganizationOffers({baseUrl,production=true,accountBearer,organizationId,cursor=null,transport=fetch}){
 if(typeof organizationId!=='string'||!UUID.test(organizationId)||(cursor!==null&&(typeof cursor!=='string'||!UUID.test(cursor))))throw new AccountSessionTransportUnavailable();
 const before=cursor?.toLowerCase()??null;
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers')+(before?'?cursor='+before:''),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const page=await readBoundedJson(response);
  if(!page||typeof page!=='object'||Array.isArray(page)||Object.keys(page).sort().join(',')!=='items,next_cursor'||!Array.isArray(page.items)||page.items.length>20)throw new AccountSessionTransportUnavailable();
  let previous=before;
  for(const row of page.items){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,delivery_mode,id,price_label,revision,status,title'||
    typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||(previous!==null&&row.id<=previous)||
    typeof row.definition_id!=='string'||!UUID.test(row.definition_id)||
    typeof row.title!=='string'||row.title.length>200||!['draft','published','paused','archived'].includes(row.status)||
    !Number.isSafeInteger(row.revision)||row.revision<1||row.revision>2147483647||
    !['online','at_location','at_customer','hybrid'].includes(row.delivery_mode)||
    !(row.price_label===null||(typeof row.price_label==='string'&&row.price_label.length<=160)))throw new AccountSessionTransportUnavailable();
   previous=row.id;
  }
  if(page.next_cursor!==null&&(page.items.length!==20||page.next_cursor!==previous))throw new AccountSessionTransportUnavailable();
  return page;
 }catch{throw new AccountSessionTransportUnavailable();}
}

export async function updateBackendOrganizationOffer({baseUrl,production=true,accountBearer,organizationId,offerId,revision,body,transport=fetch}){
 if(![organizationId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!validDraftOfferEdit(body))throw new AccountSessionTransportUnavailable();
 const edit={};
 if(Object.hasOwn(body,'title'))edit.title=body.title.trim();
 if(Object.hasOwn(body,'price_label'))edit.price_label=body.price_label===null?null:body.price_label.trim();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers/'+offerId.toLowerCase()),{
   method:'PATCH',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify(edit),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
    !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='definition_id,delivery_mode,id,price_label,revision,status,title'||
    row.id!==offerId.toLowerCase()||row.revision!==revision+1||!['draft','paused'].includes(row.status)||typeof row.definition_id!=='string'||!UUID.test(row.definition_id)||
    typeof row.title!=='string'||row.title.length>200||!['online','at_location','at_customer','hybrid'].includes(row.delivery_mode)||
    !(row.price_label===null||(typeof row.price_label==='string'&&row.price_label.length<=160))||
    (Object.hasOwn(edit,'title')&&row.title!==edit.title)||(Object.hasOwn(edit,'price_label')&&row.price_label!==edit.price_label))throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Withdraw only the specified owned offer, with a version-bound receipt. */
export async function withdrawBackendOrganizationOffer({baseUrl,production=true,accountBearer,organizationId,offerId,revision,action,transport=fetch}){
 if(![organizationId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!['pause','archive'].includes(action))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/'+action),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,revision,status'||row.id!==offerId.toLowerCase()||row.revision!==revision+1||row.status!==(action==='pause'?'paused':'archived'))throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision,status:row.status};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Activate only the specified owned offer, with a version-bound receipt. */
export async function activateBackendOrganizationOffer({baseUrl,production=true,accountBearer,organizationId,offerId,revision,action,transport=fetch}){
 if(![organizationId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647||!['publish','resume'].includes(action))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/'+action),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,revision,status'||row.id!==offerId.toLowerCase()||row.revision!==revision+1||row.status!=='published')throw new AccountSessionTransportUnavailable();
  return {kind:'updated',id:row.id,revision:row.revision,status:row.status};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Submit only the specified owned revision for moderation. */
export async function submitBackendOrganizationOfferModeration({baseUrl,production=true,accountBearer,organizationId,offerId,revision,transport=fetch}){
 if(![organizationId,offerId].every(x=>typeof x==='string'&&UUID.test(x))||!Number.isSafeInteger(revision)||revision<1||revision>=2147483647)throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/submit-moderation'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:'{}',cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([401,403,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===409?'conflict':'not_found'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='case_id,offer_id,offer_revision,state'||typeof row.case_id!=='string'||!UUID.test(row.case_id)||row.offer_id!==offerId.toLowerCase()||row.offer_revision!==revision||!['triage','in_review','decision'].includes(row.state))throw new AccountSessionTransportUnavailable();
  return {kind:'submitted',receipt:row};
 }catch{throw new AccountSessionTransportUnavailable();}
}

/** Private current moderation projection; never infer approval from a submission. */
export async function readBackendOrganizationOfferModerationStatus({baseUrl,production=true,accountBearer,organizationId,offerId,transport=fetch}){
 if(![organizationId,offerId].every(x=>typeof x==='string'&&UUID.test(x)))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations/'+organizationId.toLowerCase()+'/offers/'+offerId.toLowerCase()+'/moderation-status'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const row=await readBoundedJson(response,512);
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='offer_id,offer_revision,state'||row.offer_id!==offerId.toLowerCase()||!Number.isSafeInteger(row.offer_revision)||row.offer_revision<1||row.offer_revision>2147483647||!['not_submitted','pending','approved','rejected','closed_without_decision','stale_pending'].includes(row.state))throw new AccountSessionTransportUnavailable();
  return row;
 }catch{throw new AccountSessionTransportUnavailable();}
}

export async function listBackendOrganizations({baseUrl,production=true,accountBearer,cursor=null,transport=fetch}){
 if((cursor!==null&&(typeof cursor!=='string'||!UUID.test(cursor))))throw new AccountSessionTransportUnavailable();
 const before=cursor?.toLowerCase()??null;
 try{
  const response=await transport(endpoint(baseUrl,production,'/me/organizations')+(before?'?cursor='+before:''),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const page=await readBoundedJson(response);
  if(!page||typeof page!=='object'||Array.isArray(page)||Object.keys(page).sort().join(',')!=='items,next_cursor'||!Array.isArray(page.items)||page.items.length>20)throw new AccountSessionTransportUnavailable();
  let previous=before;
  for(const row of page.items){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,name,status'||
    typeof row.id!=='string'||!UUID.test(row.id)||row.id!==row.id.toLowerCase()||(previous!==null&&row.id<=previous)||
    typeof row.name!=='string'||!row.name.trim()||row.name.length>200||!['draft','active'].includes(row.status))throw new AccountSessionTransportUnavailable();
   previous=row.id;
  }
  if(page.next_cursor!==null&&(page.items.length!==20||page.next_cursor!==previous))throw new AccountSessionTransportUnavailable();
  return page;
 }catch{throw new AccountSessionTransportUnavailable();}
}



export function validCustomerReviewBody(body){
 return !!body&&typeof body==='object'&&Object.getPrototypeOf(body)===Object.prototype&&
  ['rating,target','comment,rating,target'].includes(Object.keys(body).sort().join(','))&&
  Reflect.ownKeys(body).length===Object.keys(body).length&&
  Object.values(Object.getOwnPropertyDescriptors(body)).every(d=>Object.hasOwn(d,'value'))&&
  ['professional','organization'].includes(body.target)&&Number.isInteger(body.rating)&&body.rating>=1&&body.rating<=5&&
  (!Object.hasOwn(body,'comment')||typeof body.comment==='string'&&body.comment.length<=3000&&!/[\u0000-\u001f\u007f]/.test(body.comment));
}
/** Server-side only. Backend derives author and contracting seller from request. */
export async function submitBackendCustomerReview({baseUrl,production=true,accountBearer,requestId,body,transport=fetch}){
 if(typeof requestId!=='string'||!UUID.test(requestId)||!validCustomerReviewBody(body))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/account/requests/'+requestId.toLowerCase()+'/reviews'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json'},
   body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  if([400,404,409].includes(response.status)){
   if(response.body)void response.body.cancel().catch(()=>{});
   return {kind:response.status===400?'invalid':response.status===404?'not_found':'conflict'};
  }
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   length!==null&&(!/^\d+$/.test(length)||Number(length)>512)){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const receipt=await readBoundedJson(response,512);
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||Object.keys(receipt).sort().join(',')!=='id,status,target'||
   typeof receipt.id!=='string'||!UUID.test(receipt.id)||receipt.target!==body.target||receipt.status!=='submitted')
   throw new AccountSessionTransportUnavailable();
  return {kind:'submitted',id:receipt.id,target:receipt.target};
 }catch{throw new AccountSessionTransportUnavailable();}
}

export async function readBackendCustomerReviewEligibility({baseUrl,production=true,accountBearer,requestId,transport=fetch}){
 if(typeof requestId!=='string'||!UUID.test(requestId))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/account/requests/'+requestId.toLowerCase()+'/review-eligibility'),{
   method:'GET',headers:headers(accountBearer),cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*private\s*(?:,|$)/i.test(cache)||!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
   length!==null&&(!/^\d+$/.test(length)||Number(length)>256)){
   if(response.body)void response.body.cancel().catch(()=>{});
   throw new AccountSessionTransportUnavailable();
  }
  const value=await readBoundedJson(response,256);
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='state,target'||
   !(value.state==='unavailable'?value.target===null:['eligible','submitted'].includes(value.state)&&['professional','organization'].includes(value.target)))throw new AccountSessionTransportUnavailable();
  return {state:value.state,target:value.target};
 }catch{throw new AccountSessionTransportUnavailable();}
}

const REPORT_REASONS=['PERSONAL_DATA','ABUSE','SPAM','UNVERIFIED_EXPERIENCE','IRRELEVANT_CONTENT'];
export function validReviewReportBody(body){
 return !!body&&typeof body==='object'&&Object.getPrototypeOf(body)===Object.prototype&&
  Reflect.ownKeys(body).length===1&&Object.hasOwn(body,'reason_code')&&
  Object.getOwnPropertyDescriptor(body,'reason_code')?.enumerable===true&&
  Object.hasOwn(Object.getOwnPropertyDescriptor(body,'reason_code'),'value')&&REPORT_REASONS.includes(body.reason_code);
}
export async function submitBackendReviewReport({baseUrl,production=true,accountBearer,reviewId,body,transport=fetch}){
 if(typeof reviewId!=='string'||!UUID.test(reviewId)||!validReviewReportBody(body))throw new AccountSessionTransportUnavailable();
 try{
  const response=await transport(endpoint(baseUrl,production,'/account/reviews/'+reviewId.toLowerCase()+'/reports'),{
   method:'POST',headers:{...headers(accountBearer),'Content-Type':'application/json'},body:JSON.stringify(body),
   cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000),
  });
  const deny=()=>{if(response.body)void response.body.cancel().catch(()=>{});};
  if([400,404,409].includes(response.status)){deny();return {kind:response.status===400?'invalid':response.status===404?'not_found':'conflict'};}
  const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
  if(response.status!==201||response.headers.has('content-range')||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??'')||
    !/(?:^|,)\s*private\s*(?:,|$)/i.test(cache)||!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
    /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
    length!==null&&(!/^\d+$/.test(length)||Number(length)>256)){deny();throw new AccountSessionTransportUnavailable();}
  const receipt=await readBoundedJson(response,256);
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||Object.keys(receipt).sort().join(',')!=='id,status'||
   typeof receipt.id!=='string'||!UUID.test(receipt.id)||receipt.status!=='submitted')throw new AccountSessionTransportUnavailable();
  return {kind:'submitted',id:receipt.id};
 }catch{throw new AccountSessionTransportUnavailable();}
}
