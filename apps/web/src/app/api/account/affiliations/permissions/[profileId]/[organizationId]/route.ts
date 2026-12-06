import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Master chooses which fields of the page one company may show. */
export async function PUT(request:NextRequest,context:{params:Promise<{profileId:string;organizationId:string}>}){
 const {profileId,organizationId}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_COMPANY_TEAM'],body=>{
  const match=ifMatch(request),fields=fieldList(body.allowed_fields);
  if(!match||!fields||!UUID.test(profileId)||!UUID.test(organizationId)||!exactKeys(body,['allowed_fields']))return null;
  return {method:'PUT',path:'/me/professional-profiles/'+profileId.toLowerCase()+'/company-views/'+organizationId.toLowerCase()+'/permissions',
   body:{allowed_fields:fields},headers:{'If-Match':match}};
 },'UPDATED');
}
