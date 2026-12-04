import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_WEB_COOKIE,readAccountWebSession} from '@/lib/account-web-session.server';
import {getAccountWebIdentity} from '@/lib/account-session-bff.server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const headers={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Cookie, Sec-Fetch-Site, Origin'};
export async function GET(request:NextRequest){
 const deny=()=>NextResponse.json({code:'UNAVAILABLE'},{status:404,headers});
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_PUBLIC_REVIEWS!=='enabled'||process.env.SERVICES_WEB_ENABLE_REVIEW_REPORTS!=='enabled')return deny();
 if(request.headers.get('sec-fetch-site')!=='same-origin'||request.headers.has('origin')||new URL(request.url).search)return deny();
 try{
  const cookie=request.cookies.get(ACCOUNT_WEB_COOKIE)?.value;
  const session=readAccountWebSession(cookie);
  if(!session)return deny();
  await getAccountWebIdentity(cookie);
  return NextResponse.json({csrf:session.csrf},{headers});
 }catch{return deny();}
}
