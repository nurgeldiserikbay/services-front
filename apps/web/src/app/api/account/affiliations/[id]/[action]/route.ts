import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Page owner accepts or declines an invitation, or ends an active link. */
export async function POST(request:NextRequest,context:{params:Promise<{id:string;action:string}>}){
 const {id,action}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_AFFILIATIONS'],body=>
  UUID.test(id)&&['accept','decline','end'].includes(action)&&exactKeys(body,[])?
   {method:'POST',path:'/me/affiliations/'+id.toLowerCase()+'/'+action}:null,'UPDATED');
}
