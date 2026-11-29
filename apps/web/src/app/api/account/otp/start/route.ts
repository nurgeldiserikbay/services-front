import {createHmac,timingSafeEqual} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_OTP_PREAUTH_COOKIE,clearAccountOtpPreauth} from '@/lib/account-otp-preauth.server';
import {ACCOUNT_OTP_CHALLENGE_COOKIE} from '@/lib/account-otp-challenge-session.server';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import {verifyAccountOtpMutationOrigin} from '@/lib/account-otp-verify-route-core.mjs';
import {readAccountOtpStart,MAX_ACCOUNT_OTP_START_BYTES} from '@/lib/account-otp-start-core.mjs';
import {startTrustedAccountOtp} from '@/lib/account-otp-start-trusted.server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie, Origin, Sec-Fetch-Site'};
function reply(status:number){return NextResponse.json({code:'UNAVAILABLE'},{status,headers});}
// The edge must strip external proof headers and sign the actual network identity.
// Independently verify the signature here before the private backend call.
function trustedProof(value:string|null):string|null{
 const raw=process.env.ACCOUNT_NETWORK_ATTESTATION_KEY??'';
 if(!/^[A-Za-z0-9+/]{43}=$/.test(raw))return null;
 const key=Buffer.from(raw,'base64');
 if(key.length!==32||key.toString('base64')!==raw)return null;
 const match=/^v1\.([0-9a-f]{64})\.([0-9]{10,13})\.([0-9a-f]{64})$/.exec(value??'');
 if(!match||Math.abs(Date.now()-Number(match[2]))>30000)return null;
 const expected=createHmac('sha256',key).update('services-otp-network:v1\n').update(match[1]).update('\n').update(match[2]).digest();
 return timingSafeEqual(expected,Buffer.from(match[3],'hex'))?value:null;
}
export async function POST(request:NextRequest){
 if(process.env.SERVICES_WEB_ENABLE_ACCOUNT_OTP_START_HTTP!=='enabled'||process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_ACCOUNT_OTP_VERIFY_BFF!=='enabled')return reply(404);
 if(!verifyAccountOtpMutationOrigin(request.headers.get('origin'),process.env.SERVICES_WEB_ORIGIN??'',request.headers.get('sec-fetch-site')))return reply(404);
 if(new URL(request.url).search||request.headers.has('transfer-encoding')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))return reply(400);
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_ACCOUNT_OTP_START_BYTES))return reply(400);
 const proof=trustedProof(request.headers.get('x-services-network-proof'));
 if(!proof)return reply(404);
 try{
  const parsed=await readAccountOtpStart(request.body);
  if(!parsed)return reply(400);
  const result=await startTrustedAccountOtp({
   body:{channel:parsed.channel,contact:parsed.contact,purpose:parsed.purpose,locale:parsed.locale,csrf_token:parsed.csrfToken},
   preauthCookie:request.cookies.get(ACCOUNT_OTP_PREAUTH_COOKIE)?.value,
   existingChallengeCookie:request.cookies.get(ACCOUNT_OTP_CHALLENGE_COOKIE)?.value,
   existingAccountCookie:request.cookies.get(ACCOUNT_WEB_COOKIE)?.value,
   trustedNetworkProof:proof,
  });
  const response=NextResponse.json({challenge_id:result.challengeId,csrf_token:result.csrf,expires_in_seconds:result.expiresInSeconds},{status:201,headers});
  response.cookies.set(result.setCookie.name,result.setCookie.value,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:300});
  const cleared=clearAccountOtpPreauth();response.cookies.set(cleared.name,cleared.value,cleared.options);
  return response;
 }catch{return reply(503);}
}
