import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_WEB_COOKIE,authenticateAccountWebMutation}
 from '@/lib/account-web-session.server';
import {validCustomerReviewBody} from '@/lib/account-session-transport.mjs';
import {submitOwnCustomerReview} from '@/lib/account-session-bff.server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEADERS={
 'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache',
 'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer',
 'X-Content-Type-Options':'nosniff','Vary':'Cookie, Origin, Sec-Fetch-Site',
} as const;
const reply=(status:number,code:string)=>NextResponse.json({code},
 {status,headers:HEADERS});

/**
 * This route is independently disabled until the account login/cookie
 * issuance flow, trusted backend ingress and staging CSRF review are ready.
 * No Authorization header or browser-selected customer ID is forwarded.
 */
export async function POST(
 request:NextRequest,context:{params:Promise<{id:string}>},
):Promise<NextResponse>{
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
    process.env.SERVICES_WEB_ENABLE_CUSTOMER_REVIEWS!=='enabled')
  return reply(404,'UNAVAILABLE');
 const auth={
  cookieValue:request.cookies.get(ACCOUNT_WEB_COOKIE)?.value,
  csrfToken:request.headers.get('x-services-csrf')??undefined,
  origin:request.headers.get('origin'),
  fetchSite:request.headers.get('sec-fetch-site'),
 };
 try{
  if(!authenticateAccountWebMutation(auth))return reply(404,'UNAVAILABLE');
 }catch{return reply(503,'UNAVAILABLE');}
 const {id}=await context.params;
 if(!UUID.test(id)||new URL(request.url).search||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??'')||
    request.headers.has('content-encoding')||!request.body)return reply(400,'INVALID_REQUEST');
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>20000))return reply(400,'INVALID_REQUEST');
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 let raw='',bytes=0,body:unknown;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   bytes+=value.byteLength;if(bytes>20000){void reader.cancel().catch(()=>{});return reply(400,'INVALID_REQUEST');}
   raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();
  if(length!==null&&Number(length)!==bytes)return reply(400,'INVALID_REQUEST');
  body=JSON.parse(raw);
 }catch{return reply(400,'INVALID_REQUEST');}finally{reader.releaseLock();}
 if(!validCustomerReviewBody(body))return reply(400,'INVALID_REQUEST');
 try{
  const result=await submitOwnCustomerReview({...auth,requestId:id,body});
  if(result.kind!=='submitted')return reply(result.kind==='conflict'?409:result.kind==='not_found'?404:400,'REVIEW_UNAVAILABLE');
  return NextResponse.json({code:'SUBMITTED',id:result.id,target:result.target},{status:201,headers:HEADERS});
 }catch{return reply(503,'UNAVAILABLE');}
}
