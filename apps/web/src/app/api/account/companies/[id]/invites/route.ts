import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Invite a published professional page; the page owner must accept. */
export async function POST(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_AFFILIATIONS'],body=>{
  if(!UUID.test(id)||!exactKeys(body,['professional_profile_id','relation_type'])||typeof body.professional_profile_id!=='string'||
   !UUID.test(body.professional_profile_id)||!(RELATION_TYPES as readonly unknown[]).includes(body.relation_type))return null;
  return {method:'POST',path:'/me/organizations/'+id.toLowerCase()+'/affiliation-invites',
   body:{professional_profile_id:body.professional_profile_id.toLowerCase(),relation_type:body.relation_type}};
 },'INVITED');
}
