import {NextRequest} from 'next/server';
import {companyMutation,exactKeys,fieldList,ifMatch,UUID,RELATION_TYPES} from '@/lib/companies.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
/** Company picks which master-allowed fields its card shows, plus its own role label. */
export async function PUT(request:NextRequest,context:{params:Promise<{id:string;profileId:string}>}){
 const {id,profileId}=await context.params;
 return companyMutation(request,['SERVICES_WEB_ENABLE_COMPANY_TEAM'],body=>{
  const match=ifMatch(request),fields=fieldList(body.selected_fields);
  if(!match||!fields||!UUID.test(id)||!UUID.test(profileId)||!exactKeys(body,['selected_fields'],['corporate_role']))return null;
  const role=body.corporate_role;
  if(role!==undefined&&role!==null&&(typeof role!=='string'||role.length>160||/[\u0000-\u001f\u007f]/.test(role)))return null;
  return {method:'PUT',path:'/me/organizations/'+id.toLowerCase()+'/professionals/'+profileId.toLowerCase()+'/view',
   body:{selected_fields:fields,corporate_role:typeof role==='string'&&role.trim()?role.trim():null},headers:{'If-Match':match}};
 },'UPDATED');
}
