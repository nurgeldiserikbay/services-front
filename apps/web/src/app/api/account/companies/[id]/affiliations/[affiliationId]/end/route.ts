import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Company withdraws an invitation or ends an active link. */
export async function POST(request:NextRequest,context:{params:Promise<{id:string;affiliationId:string}>}){
 const {id,affiliationId}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_AFFILIATIONS'],body=>
  UUID.test(id)&&UUID.test(affiliationId)&&exactKeys(body,[])?
   {method:'POST',path:'/me/organizations/'+id.toLowerCase()+'/affiliations/'+affiliationId.toLowerCase()+'/end'}:null,'UPDATED');
}
