import 'server-only';
import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_WEB_COOKIE,authenticateAccountWebMutation,readAccountWebSession} from '@/lib/account-web-session.server';

/**
 * Company, affiliation and master-card calls (docs/ru/03, ADR-0003).
 * The browser never sees the account bearer: pages read through the sealed
 * cookie, and every mutation route below checks the cookie, CSRF token and
 * same-origin headers before a strictly validated body is forwarded.
 */

export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const CARD_FIELDS=['display_name','profession','title','about'] as const;
export type CardField=typeof CARD_FIELDS[number];
export const RELATION_TYPES=['employee','contractor','renter','partner'] as const;
export type RelationType=typeof RELATION_TYPES[number];
const LIMIT=4096;
const NO_STORE={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie, Origin, Sec-Fetch-Site'};

export class CompaniesUnavailable extends Error{}

function backendUrl(path:string):URL{
 const raw=process.env.SERVICES_API_BASE_URL??'';
 const base=new URL(raw.replace(/\/$/,'')+path);
 if(!['http:','https:'].includes(base.protocol)||(process.env.NODE_ENV==='production'&&base.protocol!=='https:')||base.username||base.password)
  throw new CompaniesUnavailable();
 return base;
}

/** One bounded backend call. Returns status and parsed JSON (or null). */
async function call(method:string,path:string,bearer:string|null,body?:unknown,extra:Record<string,string>={}){
 const headers:Record<string,string>={Accept:'application/json',...extra};
 if(bearer)headers.Authorization='Bearer '+bearer;
 if(body!==undefined)headers['Content-Type']='application/json';
 const response=await fetch(backendUrl(path),{method,headers,body:body===undefined?undefined:JSON.stringify(body),
  cache:'no-store',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(5000)});
 const text=await response.text();
 if(text.length>65536)throw new CompaniesUnavailable();
 let json:unknown=null;
 try{json=text?JSON.parse(text):null;}catch{json=null;}
 return {status:response.status,json};
}

// ---------------------------------------------------------------------------
// Reads for server-rendered pages

export type CompanyAffiliation={
 id:string;professional_id:string;professional_title:string|null;status:'pending'|'active'|'declined'|'ended';
 relation_type:RelationType|null;master_allowed_fields:CardField[];selected_fields:CardField[];
 corporate_role:string|null;view_revision:number|null;published:boolean;
};
export type OwnAffiliation={
 id:string;organization_id:string;organization_name:string;professional_id:string;
 status:'pending'|'active'|'declined'|'ended';relation_type:RelationType|null;allowed_fields:CardField[];view_revision:number|null;
};
export type PublicTeamCard={
 organization_id:string;professional_id:string;slug:string;corporate_role:string|null;
 display_name?:string;profession?:string;title?:string;about?:string;
};

const isFields=(v:unknown):v is CardField[]=>Array.isArray(v)&&v.every(x=>(CARD_FIELDS as readonly string[]).includes(x as string));
const isStatus=(v:unknown)=>v==='pending'||v==='active'||v==='declined'||v==='ended';
const isRelation=(v:unknown)=>v===null||(RELATION_TYPES as readonly unknown[]).includes(v);
const isRevision=(v:unknown)=>v===null||(typeof v==='number'&&Number.isSafeInteger(v)&&v>=1);
const isText=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;

function items(json:unknown):unknown[]{
 if(!json||typeof json!=='object'||!Array.isArray((json as {items?:unknown}).items))throw new CompaniesUnavailable();
 const list=(json as {items:unknown[]}).items;
 if(list.length>100)throw new CompaniesUnavailable();
 return list;
}

function bearerFrom(cookie:string|undefined):string{
 const session=readAccountWebSession(cookie);
 if(!session)throw new CompaniesUnavailable();
 return session.token;
}

export async function getCompanyAffiliations(cookie:string|undefined,organizationId:string):Promise<CompanyAffiliation[]>{
 if(!UUID.test(organizationId))throw new CompaniesUnavailable();
 const {status,json}=await call('GET','/me/organizations/'+organizationId.toLowerCase()+'/affiliations',bearerFrom(cookie));
 if(status!==200)throw new CompaniesUnavailable();
 return items(json).map(raw=>{
  const r=raw as CompanyAffiliation;
  if(!UUID.test(r.id)||!UUID.test(r.professional_id)||!(r.professional_title===null||isText(r.professional_title,180))||!isStatus(r.status)||
   !isRelation(r.relation_type)||!isFields(r.master_allowed_fields)||!isFields(r.selected_fields)||
   !(r.corporate_role===null||isText(r.corporate_role,160))||!isRevision(r.view_revision)||typeof r.published!=='boolean')
   throw new CompaniesUnavailable();
  return r;
 });
}

export async function getOwnAffiliations(cookie:string|undefined):Promise<OwnAffiliation[]>{
 const {status,json}=await call('GET','/me/affiliations',bearerFrom(cookie));
 if(status!==200)throw new CompaniesUnavailable();
 return items(json).map(raw=>{
  const r=raw as OwnAffiliation;
  if(!UUID.test(r.id)||!UUID.test(r.organization_id)||!isText(r.organization_name,200)||!UUID.test(r.professional_id)||
   !isStatus(r.status)||!isRelation(r.relation_type)||!isFields(r.allowed_fields)||!isRevision(r.view_revision))
   throw new CompaniesUnavailable();
  return r;
 });
}

/** Public team of an ACTIVE company; an empty list when the feature is off or nothing is published. */
export async function getPublicCompanyTeam(organizationId:string):Promise<PublicTeamCard[]>{
 if(!UUID.test(organizationId))return [];
 const {status,json}=await call('GET','/organizations/'+organizationId.toLowerCase()+'/professionals',null);
 if(status!==200)return [];
 return items(json).flatMap(raw=>{
  const r=raw as PublicTeamCard;
  const ok=UUID.test(r.professional_id)&&typeof r.slug==='string'&&/^[a-z0-9-]{1,160}$/.test(r.slug)&&
   (r.corporate_role===null||isText(r.corporate_role,160))&&
   (['display_name','profession','title','about'] as const).every(k=>r[k]===undefined||isText(r[k],3000));
  return ok?[r]:[];
 });
}

// ---------------------------------------------------------------------------
// Mutation routes

type Forward={method:'POST'|'PUT';path:string;body?:unknown;headers?:Record<string,string>};
const reply=(status:number,code:string,extra:Record<string,unknown>={})=>NextResponse.json({code,...extra},{status,headers:NO_STORE});

/**
 * Shared guard for every company mutation: feature flags, sealed cookie,
 * CSRF + same-origin, JSON body within 4 KiB, then a route-specific validator
 * that returns the exact backend call (or null for 400).
 */
export async function companyMutation(request:NextRequest,flags:string[],build:(body:Record<string,unknown>,request:NextRequest)=>Forward|null,okCode:string){
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||flags.some(f=>process.env[f]!=='enabled'))return reply(404,'UNAVAILABLE');
 const auth={cookieValue:request.cookies.get(ACCOUNT_WEB_COOKIE)?.value,csrfToken:request.headers.get('x-services-csrf')??undefined,
  origin:request.headers.get('origin'),fetchSite:request.headers.get('sec-fetch-site')};
 let session;
 try{session=authenticateAccountWebMutation(auth);}catch{return reply(503,'UNAVAILABLE');}
 if(!session)return reply(404,'UNAVAILABLE');
 if(new URL(request.url).search||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??'')||
  request.headers.has('content-encoding'))return reply(400,'INVALID_REQUEST');
 let body:unknown;
 try{
  const text=await request.text();
  if(new TextEncoder().encode(text).byteLength>LIMIT)return reply(400,'INVALID_REQUEST');
  body=JSON.parse(text);
 }catch{return reply(400,'INVALID_REQUEST');}
 if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,'INVALID_REQUEST');
 const forward=build(body as Record<string,unknown>,request);
 if(!forward)return reply(400,'INVALID_REQUEST');
 try{
  const {status,json}=await call(forward.method,forward.path,session.accountBearer,forward.body,forward.headers);
  if(status===200||status===201){
   const id=json&&typeof json==='object'&&typeof (json as {id?:unknown}).id==='string'&&UUID.test((json as {id:string}).id)?(json as {id:string}).id:undefined;
   return reply(status,okCode,id?{id}:{});
  }
  if(status===409)return reply(409,'CONFLICT');
  if(status===400)return reply(400,'INVALID_REQUEST');
  if(status===401||status===403||status===404)return reply(404,'UNAVAILABLE');
  return reply(503,'UNAVAILABLE');
 }catch{return reply(503,'UNAVAILABLE');}
}

export function exactKeys(body:Record<string,unknown>,required:string[],optional:string[]=[]){
 const keys=Object.keys(body);
 return required.every(k=>keys.includes(k))&&keys.every(k=>required.includes(k)||optional.includes(k));
}
export function fieldList(value:unknown):CardField[]|null{
 if(!Array.isArray(value)||value.length>CARD_FIELDS.length||new Set(value).size!==value.length||
  !value.every(v=>(CARD_FIELDS as readonly unknown[]).includes(v)))return null;
 return value as CardField[];
}
export function ifMatch(request:NextRequest):string|null{
 const match=request.headers.get('if-match');
 return match&&/^"[1-9][0-9]{0,9}"$/.test(match)?match:null;
}

/** CSRF token for client forms on a page already authorized by a backend read. */
export function sessionCsrf(cookie:string|undefined):string{
 const session=readAccountWebSession(cookie);
 if(!session)throw new CompaniesUnavailable();
 return session.csrf;
}
