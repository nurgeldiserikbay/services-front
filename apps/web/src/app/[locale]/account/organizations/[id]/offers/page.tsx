import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale} from '@/lib/i18n';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import CreateOfferForm from './CreateOfferForm';
import {getPublicProfessions,getPublicServiceDefinitions,type ProfessionOption} from '@/lib/api';
import EditOfferForm from './EditOfferForm';
import WithdrawOfferButton from './WithdrawOfferButton';
import ActivateOfferButton from './ActivateOfferButton';
import SubmitOfferModerationButton from './SubmitOfferModerationButton';
import {getOwnOrganizationOffers,getOwnOrganizationOfferModerationStatus} from '@/lib/account-session-bff.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default async function OffersPage({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{cursor?:string|string[];profession?:string|string[]}>}){
 const {locale,id}=await params;
 const {cursor,profession}=await searchParams;
 if(!isLocale(locale)||!uuid.test(id)||(profession!==undefined&&(typeof profession!=='string'||!uuid.test(profession)))||(cursor!==undefined&&(typeof cursor!=='string'||!uuid.test(cursor)))||
  process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFERS!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_INVENTORY!=='enabled')notFound();
 const cookieValue=(await cookies()).get(ACCOUNT_WEB_COOKIE)?.value;
 let page;
 try{page=await getOwnOrganizationOffers(cookieValue,id,cursor??null);}catch{notFound();}
 const moderationEnabled=process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_MODERATION_STATUS==='enabled';
 const moderation=new Map<string,string>();
 if(moderationEnabled){
  const eligible=page.items.filter(offer=>offer.status==='draft'||offer.status==='paused');
  // Bound fan-out to four requests at a time, with per-request transport deadline.
  for(let offset=0;offset<eligible.length;offset+=4){
   await Promise.all(eligible.slice(offset,offset+4).map(async offer=>{
    try{const value=await getOwnOrganizationOfferModerationStatus(cookieValue,id,offer.id);moderation.set(offer.id,value.offer_revision===offer.revision?value.state:'unavailable');}
    catch{moderation.set(offer.id,'unavailable');}
   }));
  }
 }
 const kk=locale==='kk';
 let definitions:ProfessionOption[]=[],professions:ProfessionOption[]=[];
 const creationEnabled=process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_CREATION==='enabled';
 let taxonomyUnavailable=false;
 if(creationEnabled){
  try{
   professions=await getPublicProfessions();
   if(profession!==undefined&&professions.some(p=>p.id===profession.toLowerCase()))
    definitions=await getPublicServiceDefinitions(profession);
  }catch{taxonomyUnavailable=true;}
 }

 const moderationLabels:Record<string,string>={
  not_submitted:kk?'Модерацияға жіберілмеген':'Не отправлена на модерацию',
  pending:kk?'Тексеріліп жатыр':'На рассмотрении',
  approved:kk?'Мақұлданған':'Одобрена',
  rejected:kk?'Қабылданбаған':'Отклонена',
  stale_pending:kk?'Алдыңғы нұсқа қаралуда':'На рассмотрении предыдущая версия',
  closed_without_decision:kk?'Шешімсіз жабылған':'Закрыта без решения',
  unavailable:kk?'Күйі белгісіз. Бетті жаңартыңыз.':'Статус недоступен. Обновите страницу.',
 };
 const base='/'+locale+'/account/organizations/'+id+'/offers';
 const statuses={draft:kk?'Жоба':'Черновик',published:kk?'Жарияланған':'Опубликована',paused:kk?'Тоқтатылған':'На паузе',archived:kk?'Архивте':'В архиве'};
 const modes={online:kk?'Онлайн':'Онлайн',at_location:kk?'Компания мекенжайында':'В компании',at_customer:kk?'Клиенттің мекенжайында':'У клиента',hybrid:kk?'Аралас':'Смешанный'};
 return <main id="main-content" className="shell">
  <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link>
   <Link href={'/'+locale+'/account/organizations'}>{kk?'Компанияларым':'Мои компании'}</Link>
  </header>
  <h1>{kk?'Компания қызметтері':'Услуги компании'}</h1>
  {creationEnabled&&<section>
   <form action={base} method="get">
    <label htmlFor="corporate-profession">{kk?'Мамандық':'Профессия'}</label>
    <select id="corporate-profession" name="profession" defaultValue={profession?.toLowerCase()??''} required>
     <option value="">{kk?'Таңдаңыз':'Выберите'}</option>
     {professions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    <button type="submit" disabled={!professions.length}>{kk?'Қызмет түрлерін көрсету':'Показать виды услуг'}</button>
   </form>
   {taxonomyUnavailable&&<p role="status">{kk?'Каталог қолжетімсіз. Кейін қайталаңыз.':'Каталог недоступен. Повторите позже.'}</p>}
   {!taxonomyUnavailable&&profession&&definitions.length===0&&<p>{kk?'Қызмет түрлері табылмады.':'Виды услуг не найдены.'}</p>}
  </section>}
  {definitions.length>0&&<CreateOfferForm key={profession} kk={kk} csrf={page.csrf} organizationId={id} definitions={definitions}/>}
  {page.items.length===0?<p>{kk?'Бұл бетте қызметтер жоқ.':'На этой странице нет услуг.'}</p>:
   <ul>{page.items.map(offer=><li key={offer.id}><article>
    <h2>{offer.title}</h2>
    <p>{statuses[offer.status]} · {modes[offer.delivery_mode]}</p>
    {offer.price_label!==null&&<p>{offer.price_label}</p>}
    <p>{kk?'Нұсқа':'Версия'}: {offer.revision}</p>
    {moderationEnabled&&moderation.has(offer.id)&&<p>{kk?'Модерация':'Модерация'}: {moderationLabels[moderation.get(offer.id)??'unavailable']}</p>}
    {process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_EDITING==='enabled'&&(offer.status==='draft'||offer.status==='paused')&&moderationEnabled&&['not_submitted','rejected','closed_without_decision','approved'].includes(moderation.get(offer.id)??'')&&<EditOfferForm key={offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} organizationId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_MODERATION_INTAKE==='enabled'&&(offer.status==='draft'||offer.status==='paused')&&(moderationEnabled&&moderation.get(offer.id)==='not_submitted')&&<SubmitOfferModerationButton key={'moderation:'+offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} organizationId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_ACTIVATION==='enabled'&&(offer.status==='draft'||offer.status==='paused')&&(moderationEnabled&&moderation.get(offer.id)==='approved')&&<ActivateOfferButton key={'activate:'+offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} organizationId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_ORGANIZATION_OFFER_WITHDRAWAL==='enabled'&&offer.status!=='archived'&&(offer.status==='published'||(moderationEnabled&&['not_submitted','rejected','closed_without_decision','approved'].includes(moderation.get(offer.id)??'')))&&<WithdrawOfferButton key={offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} organizationId={id} offer={offer}/>}
   </article></li>)}</ul>}
  <nav aria-label={kk?'Қызметтер беттері':'Страницы услуг'}>
   {cursor&&<Link href={base+(profession?'?profession='+encodeURIComponent(profession):'')}>{kk?'Бірінші бет':'Первая страница'}</Link>}
   {page.next_cursor&&<Link href={base+'?cursor='+encodeURIComponent(page.next_cursor)+(profession?'&profession='+encodeURIComponent(profession):'')}>{kk?'Келесі бет':'Следующая страница'}</Link>}
  </nav>
 </main>;
}
