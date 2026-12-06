import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale} from '@/lib/i18n';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import {getOwnAffiliations,sessionCsrf} from '@/lib/companies.server';
import CompanyActionButton from '@/components/companies/CompanyActionButton';
import CardFieldsForm from '@/components/companies/CardFieldsForm';
import {RELATION_LABELS} from '@/components/companies/labels';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';

/** Professional side: invitations from companies and what each company may show. */
export default async function AffiliationsPage({params}:{params:Promise<{locale:string}>}){
 const {locale}=await params;
 if(!isLocale(locale)||process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_AFFILIATIONS!=='enabled')notFound();
 const cookie=(await cookies()).get(ACCOUNT_WEB_COOKIE)?.value;
 let items,csrf;
 try{items=await getOwnAffiliations(cookie);csrf=sessionCsrf(cookie);}catch{notFound();}
 const kk=locale==='kk',cards=process.env.SERVICES_WEB_ENABLE_COMPANY_TEAM==='enabled';
 const relations=kk?RELATION_LABELS.kk:RELATION_LABELS.ru;
 return <main id="main-content" className="shell">
  <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link>
   <Link href={'/'+locale+'/account'}>{kk?'Аккаунтым':'Мой аккаунт'}</Link></header>
  <h1>{kk?'Компаниялармен байланыс':'Сотрудничество с компаниями'}</h1>
  <p>{kk?'Сіздің жеке бетіңіз сізде қалады. Компания тек сіз рұқсат еткен өрістерді көрсете алады.':'Личная страница остаётся вашей. Компания может показать только те поля, которые вы разрешили.'}</p>
  {items.length===0?<p>{kk?'Шақырулар жоқ.':'Приглашений нет.'}</p>:<ul>{items.map(item=><li key={item.id}><article>
   <h2>{item.organization_name}</h2>
   <p>{item.status==='pending'?(kk?'Сізді шақырады':'Приглашает вас'):(kk?'Белсенді байланыс':'Активное сотрудничество')}{item.relation_type?' · '+relations[item.relation_type]:''}</p>
   {item.status==='pending'&&<p>
    <CompanyActionButton kk={kk} csrf={csrf} url={'/api/account/affiliations/'+item.id+'/accept'} label={kk?'Қабылдау':'Принять'} done={kk?'Қабылданды.':'Принято.'}/>
    {' '}<CompanyActionButton kk={kk} csrf={csrf} url={'/api/account/affiliations/'+item.id+'/decline'} label={kk?'Бас тарту':'Отклонить'} done={kk?'Бас тартылды.':'Отклонено.'}/>
   </p>}
   {item.status==='active'&&<>
    {cards&&item.view_revision!==null&&<CardFieldsForm key={item.id} kk={kk} csrf={csrf}
     url={'/api/account/affiliations/permissions/'+item.professional_id+'/'+item.organization_id} revision={item.view_revision}
     options={['display_name','profession','title','about']} initial={item.allowed_fields} bodyKey="allowed_fields"
     heading={kk?'Осы компанияға қай өрістерді көрсетуге рұқсат етемін':'Что этой компании можно показывать из моей страницы'}
     done={kk?'Рұқсаттар сақталды.':'Разрешения сохранены.'}/>}
    <CompanyActionButton kk={kk} csrf={csrf} url={'/api/account/affiliations/'+item.id+'/end'} label={kk?'Байланысты аяқтау':'Завершить сотрудничество'}
     confirm={kk?'Растау':'Подтвердить'} done={kk?'Аяқталды.':'Завершено.'}/>
   </>}
  </article></li>)}</ul>}
 </main>;
}
