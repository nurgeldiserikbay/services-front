import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_WEB_COOKIE,authenticateAccountWebMutation} from '@/lib/account-web-session.server';
import {createOwnOrganizationOffer} from '@/lib/account-session-bff.server';
import {offerDeliveryFields,type OfferDeliveryMode} from '@/lib/account-session-transport.mjs';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie, Origin, Sec-Fetch-Site'};
const reply=(status:number,code:string)=>NextResponse.json({code},{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMIT=4096;
const ALLOWED_BODIES=new Set(['definition_id,title','definition_id,delivery_mode,title','city_id,definition_id,delivery_mode,title']);
export async function POST(request:NextRequest,context:{params:Promise<{id:string}>}){
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFERS!=='enabled'||process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_CREATION!=='enabled')return reply(404,'UNAVAILABLE');
 const auth={cookieValue:request.cookies.get(ACCOUNT_WEB_COOKIE)?.value,csrfToken:request.headers.get('x-services-csrf')??undefined,origin:request.headers.get('origin'),fetchSite:request.headers.get('sec-fetch-site')};
 try{if(!authenticateAccountWebMutation(auth))return reply(404,'UNAVAILABLE');}catch{return reply(503,'UNAVAILABLE');}
 const {id}=await context.params,key=request.headers.get('idempotency-key');
 if(!uuid.test(id)||!key||!uuid.test(key)||new URL(request.url).search||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??'')||request.headers.has('content-encoding')||!request.body)return reply(400,'INVALID_REQUEST');
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT))return reply(400,'INVALID_REQUEST');
 let body:unknown;
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>LIMIT){await reader.cancel();return reply(400,'INVALID_REQUEST');}text+=decoder.decode(value,{stream:true});}
  if(length!==null&&Number(length)!==bytes)return reply(400,'INVALID_REQUEST');
  body=JSON.parse(text+decoder.decode());
 }catch{return reply(400,'INVALID_REQUEST');}finally{reader.releaseLock();}
 if(!body||typeof body!=='object'||Array.isArray(body)||!ALLOWED_BODIES.has(Object.keys(body).sort().join(','))||!('definition_id' in body)||typeof body.definition_id!=='string'||!uuid.test(body.definition_id)||!('title' in body)||typeof body.title!=='string'||body.title.trim().length<3||body.title.trim().length>200||/[\u0000-\u001f\u007f]/.test(body.title))return reply(400,'INVALID_REQUEST');
 const fields=body as {delivery_mode?:unknown;city_id?:unknown};
 if(!offerDeliveryFields(fields.delivery_mode,fields.city_id))return reply(400,'INVALID_REQUEST');
 const deliveryMode=(fields.delivery_mode??'online') as OfferDeliveryMode,cityId=deliveryMode==='online'?null:fields.city_id as string;
 try{
  const result=await createOwnOrganizationOffer({...auth,organizationId:id,definitionId:body.definition_id,title:body.title,idempotencyKey:key,deliveryMode,cityId});
  if(result.kind==='created')return NextResponse.json({code:'CREATED',id:result.id},{status:201,headers});
  return result.kind==='conflict'?reply(409,'CONFLICT'):reply(404,'UNAVAILABLE');
 }catch{return reply(503,'UNAVAILABLE');}
}
