import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale} from '@/lib/i18n';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import {getCompanyAffiliations,sessionCsrf,UUID} from '@/lib/companies.server';
import InviteProfessionalForm from '@/components/companies/InviteProfessionalForm';
import CompanyActionButton from '@/components/companies/CompanyActionButton';
import CardFieldsForm from '@/components/companies/CardFieldsForm';
import {RELATION_LABELS} from '@/components/companies/labels';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';

/** Company side of affiliations: invite masters, choose card fields, end links. */
export default async function CompanyTeamPage({params}:{params:Promise<{locale:string;id:string}>}){
 const {locale,id}=await params;
 if(!isLocale(locale)||!UUID.test(id)||process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_AFFILIATIONS!=='enabled')notFound();
 const cookie=(await cookies()).get(ACCOUNT_WEB_COOKIE)?.value;
 let items,csrf;
 try{items=await getCompanyAffiliations(cookie,id);csrf=sessionCsrf(cookie);}catch{notFound();}
 const kk=locale==='kk',cards=process.env.SERVICES_WEB_ENABLE_COMPANY_TEAM==='enabled';
 const relations=kk?RELATION_LABELS.kk:RELATION_LABELS.ru;
 const statusText={pending:kk?'Растауды күтуде':'Ждёт подтверждения',active:kk?'Белсенді':'Активна',declined:kk?'Бас тартылды':'Отклонена',ended:kk?'Аяқталды':'Завершена'};
 const live=items.filter(i=>i.status==='pending'||i.status==='active');
 return <main id="main-content" className="shell">
  <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link>
   <Link href={'/'+locale+'/account/organizations'}>{kk?'Менің компанияларым':'Мои компании'}</Link></header>
  <h1>{kk?'Компания командасы':'Команда компании'}</h1>
  <p>{kk?'Маман өз бетінің қай өрістерін көрсетуге болатынын өзі шешеді. Компания тек солардың ішінен таңдайды.':'Специалист сам решает, какие поля его страницы можно показывать. Компания выбирает только из разрешённых.'}</p>
  {live.length===0?<p>{kk?'Әзірге ешкім жоқ.':'Пока никого нет.'}</p>:<ul>{live.map(item=><li key={item.id}><article>
   <h2>{item.professional_title??(kk?'Маман':'Специалист')}</h2>
   <p>{statusText[item.status]}{item.relation_type?' · '+relations[item.relation_type]:''}{item.published?(kk?' · Жарияланған':' · Опубликована'):''}</p>
   {cards&&item.status==='active'&&item.view_revision!==null&&<CardFieldsForm key={item.id} kk={kk} csrf={csrf}
    url={'/api/account/companies/'+id+'/professionals/'+item.professional_id+'/view'} revision={item.view_revision}
    options={item.master_allowed_fields} initial={item.selected_fields} bodyKey="selected_fields" role={item.corporate_role}
    heading={kk?'Компания бетіндегі карточкада не көрсетіледі':'Что показать в карточке на странице компании'}
    done={kk?'Карточка жарияланды.':'Карточка опубликована.'}/>}
   <CompanyActionButton kk={kk} csrf={csrf} url={'/api/account/companies/'+id+'/affiliations/'+item.id+'/end'}
    label={item.status==='pending'?(kk?'Шақыруды қайтарып алу':'Отозвать приглашение'):(kk?'Байланысты аяқтау':'Завершить сотрудничество')}
    confirm={kk?'Растау':'Подтвердить'} done={kk?'Дайын.':'Готово.'}/>
  </article></li>)}</ul>}
  <InviteProfessionalForm kk={kk} csrf={csrf} organizationId={id}/>
 </main>;
}
