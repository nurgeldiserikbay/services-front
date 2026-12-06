import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale} from '@/lib/i18n';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import {getOwnOrganizations} from '@/lib/account-session-bff.server';
import {sessionCsrf} from '@/lib/companies.server';
import CreateCompanyForm from '@/components/companies/CreateCompanyForm';
import CompanyActionButton from '@/components/companies/CompanyActionButton';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default async function OrganizationsPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{cursor?:string|string[]}>}){
 const {locale}=await params;
 const {cursor}=await searchParams;
 if(!isLocale(locale)||(cursor!==undefined&&(typeof cursor!=='string'||!uuid.test(cursor)))||
  process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFERS!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_ORGANIZATION_INVENTORY!=='enabled')notFound();
 let page;
 const cookie=(await cookies()).get(ACCOUNT_WEB_COOKIE)?.value;
 try{page=await getOwnOrganizations(cookie,cursor??null);}catch{notFound();}
 const companies=process.env.SERVICES_WEB_ENABLE_COMPANIES==='enabled',team=process.env.SERVICES_WEB_ENABLE_AFFILIATIONS==='enabled';
 const csrf=companies?sessionCsrf(cookie):'';
 const kk=locale==='kk',base='/'+locale+'/account/organizations';
 return <main id="main-content" className="shell">
  <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link>
   {process.env.SERVICES_WEB_ENABLE_ACCOUNT_HOME==='enabled'&&<Link href={'/'+locale+'/account'}>{kk?'Аккаунтым':'Мой аккаунт'}</Link>}
  </header>
  <h1>{kk?'Менің компанияларым':'Мои компании'}</h1>
  {page.items.length===0?<p>{kk?'Басқаруға қолжетімді компаниялар жоқ.':'Нет доступных для управления компаний.'}</p>:
   <ul>{page.items.map(organization=><li key={organization.id}><article>
    <h2>{organization.name}</h2>
    <p>{organization.status==='active'?(kk?'Белсенді':'Активна'):(kk?'Жоба':'Черновик')}</p>
    {process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_INVENTORY==='enabled'&&<Link href={base+'/'+organization.id+'/offers'}>{kk?'Қызметтерді басқару':'Управление услугами'}</Link>}
    {team&&<> · <Link href={base+'/'+organization.id+'/team'}>{kk?'Команда':'Команда'}</Link></>}
    {companies&&organization.status==='draft'&&<p><CompanyActionButton kk={kk} csrf={csrf} url={'/api/account/companies/'+organization.id+'/submit-moderation'} label={kk?'Тексеруге жіберу':'Отправить на проверку'} done={kk?'Тексеруге жіберілді.':'Отправлено на проверку.'}/></p>}
    {organization.status==='active'&&<p><Link href={'/'+locale+'/organizations/'+organization.id}>{kk?'Жария бет':'Публичная страница'}</Link></p>}
   </article></li>)}</ul>}
  {companies&&<CreateCompanyForm kk={kk} csrf={csrf}/>}
  <nav aria-label={kk?'Компаниялар беттері':'Страницы компаний'}>
   {cursor&&<Link href={base}>{kk?'Бірінші бет':'Первая страница'}</Link>}
   {page.next_cursor&&<Link href={base+'?cursor='+encodeURIComponent(page.next_cursor)}>{kk?'Келесі бет':'Следующая страница'}</Link>}
  </nav>
 </main>;
}
