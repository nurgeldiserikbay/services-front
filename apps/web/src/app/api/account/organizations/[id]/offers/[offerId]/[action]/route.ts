import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_WEB_COOKIE,authenticateAccountWebMutation} from '@/lib/account-web-session.server';
import {withdrawOwnOrganizationOffer,activateOwnOrganizationOffer,submitOwnOrganizationOfferModeration} from '@/lib/account-session-bff.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie, Origin, Sec-Fetch-Site'};
const reply=(status:number,code:string)=>NextResponse.json({code},{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMIT=128;
export async function POST(request:NextRequest,context:{params:Promise<{id:string;offerId:string;action:string}>}){
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFERS!=='enabled')return reply(404,'UNAVAILABLE');
 const auth={cookieValue:request.cookies.get(ACCOUNT_WEB_COOKIE)?.value,csrfToken:request.headers.get('x-services-csrf')??undefined,origin:request.headers.get('origin'),fetchSite:request.headers.get('sec-fetch-site')};
 try{if(!authenticateAccountWebMutation(auth))return reply(404,'UNAVAILABLE');}catch{return reply(503,'UNAVAILABLE');}
 const {id,offerId,action}=await context.params;const match=request.headers.get('if-match');
 if(action!=='pause'&&action!=='archive'&&action!=='publish'&&action!=='resume'&&action!=='submit-moderation')return reply(404,'UNAVAILABLE');
 if(action==='pause'||action==='archive'){
  if(process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_WITHDRAWAL!=='enabled')return reply(404,'UNAVAILABLE');
 }else if(action==='submit-moderation'){
  if(process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_MODERATION_INTAKE!=='enabled')return reply(404,'UNAVAILABLE');
 }else if(process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_ACTIVATION!=='enabled')return reply(404,'UNAVAILABLE');
 if(!uuid.test(id)||!uuid.test(offerId)||!match||!/^"[1-9][0-9]{0,9}"$/.test(match)||new URL(request.url).search||
 !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??'')||request.headers.has('content-encoding')||!request.body)return reply(400,'INVALID_REQUEST');
 const revision=Number(match.slice(1,-1));
 if(revision>=2147483647)return reply(400,'INVALID_REQUEST');
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT))return reply(400,'INVALID_REQUEST');
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array))return reply(400,'INVALID_REQUEST');bytes+=value.byteLength;if(bytes>LIMIT){await reader.cancel();return reply(400,'INVALID_REQUEST');}text+=decoder.decode(value,{stream:true});}
  if(length!==null&&Number(length)!==bytes)return reply(400,'INVALID_REQUEST');
  const body:unknown=JSON.parse(text+decoder.decode());
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)return reply(400,'INVALID_REQUEST');
 }catch{return reply(400,'INVALID_REQUEST');}finally{reader.releaseLock();}
 try{
  const common={...auth,organizationId:id,offerId,revision};
  if(action==='submit-moderation'){
   const result=await submitOwnOrganizationOfferModeration(common);
   if(result.kind==='submitted')return NextResponse.json({code:'SUBMITTED',...result.receipt},{status:200,headers});
   return result.kind==='conflict'?reply(409,'CONFLICT'):reply(404,'UNAVAILABLE');
  }
  const result=action==='pause'||action==='archive'
   ?await withdrawOwnOrganizationOffer({...common,action})
   :await activateOwnOrganizationOffer({...common,action});
  if(result.kind==='updated')return NextResponse.json({code:'UPDATED',id:result.id,revision:result.revision,status:result.status},{status:200,headers});
  return result.kind==='conflict'?reply(409,'CONFLICT'):reply(404,'UNAVAILABLE');
 }catch{return reply(503,'UNAVAILABLE');}
}
