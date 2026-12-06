import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const SLUG=/^[a-z0-9](?:[a-z0-9-]{1,158})[a-z0-9]$/;
/** Create a DRAFT company owned by the signed-in account. */
export async function POST(request:NextRequest){
 return companyMutation(request,['SERVICES_WEB_ENABLE_COMPANIES'],body=>{
  const key=request.headers.get('idempotency-key');
  if(!key||!UUID.test(key)||!exactKeys(body,['name','slug'])||typeof body.name!=='string'||typeof body.slug!=='string')return null;
  const name=body.name.trim(),slug=body.slug.trim();
  if(name.length<2||name.length>200||/[\u0000-\u001f\u007f]/.test(name)||!SLUG.test(slug)||slug.includes('--'))return null;
  return {method:'POST',path:'/me/organizations',body:{name,slug},headers:{'Idempotency-Key':key}};
 },'CREATED');
}
