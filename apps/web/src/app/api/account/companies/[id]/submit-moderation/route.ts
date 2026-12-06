import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Send a DRAFT company for verification. */
export async function POST(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_COMPANIES'],body=>
  UUID.test(id)&&exactKeys(body,[])?{method:'POST',path:'/me/organizations/'+id.toLowerCase()+'/submit-moderation'}:null,'SUBMITTED');
}
