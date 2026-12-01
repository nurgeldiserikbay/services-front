import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale} from '@/lib/i18n';
import {ACCOUNT_WEB_COOKIE} from '@/lib/account-web-session.server';
import EditOfferForm from './EditOfferForm';
import WithdrawOfferButton from './WithdrawOfferButton';
import ActivateOfferButton from './ActivateOfferButton';
import SubmitOfferModerationButton from './SubmitOfferModerationButton';
import {getOwnProfessionalOffers} from '@/lib/account-session-bff.server';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default async function OffersPage({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{cursor?:string|string[]}>}){
 const {locale,id}=await params;
 const {cursor}=await searchParams;
 if(!isLocale(locale)||!uuid.test(id)||(cursor!==undefined&&(typeof cursor!=='string'||!uuid.test(cursor)))||
  process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_PROFILES!=='enabled'||
  process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_OFFER_INVENTORY!=='enabled')notFound();
 let page;
 try{page=await getOwnProfessionalOffers((await cookies()).get(ACCOUNT_WEB_COOKIE)?.value,id,cursor??null);}catch{notFound();}
 const kk=locale==='kk';
 const base='/'+locale+'/account/profiles/'+id+'/offers';
 const statuses={draft:kk?'Жоба':'Черновик',published:kk?'Жарияланған':'Опубликована',paused:kk?'Тоқтатылған':'На паузе',archived:kk?'Архивте':'В архиве'};
 const modes={online:kk?'Онлайн':'Онлайн',at_location:kk?'Маманның мекенжайында':'У специалиста',at_customer:kk?'Клиенттің мекенжайында':'У клиента',hybrid:kk?'Аралас':'Смешанный'};
 return <main id="main-content" className="shell">
  <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link>
   <Link href={'/'+locale+'/account/profiles'}>{kk?'Профильдерім':'Мои профили'}</Link>
  </header>
  <h1>{kk?'Менің қызметтерім':'Мои услуги'}</h1>
  {page.items.length===0?<p>{kk?'Бұл бетте қызметтер жоқ.':'На этой странице нет услуг.'}</p>:
   <ul>{page.items.map(offer=><li key={offer.id}><article>
    <h2>{offer.title}</h2>
    <p>{statuses[offer.status]} · {modes[offer.delivery_mode]}</p>
    {offer.price_label!==null&&<p>{offer.price_label}</p>}
    <p>{kk?'Нұсқа':'Версия'}: {offer.revision}</p>
    {process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_OFFER_EDITING==='enabled'&&offer.status==='draft'&&<EditOfferForm kk={kk} csrf={page.csrf} profileId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_OFFER_MODERATION_INTAKE==='enabled'&&(offer.status==='draft'||offer.status==='paused')&&<SubmitOfferModerationButton key={'moderation:'+offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} profileId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_OFFER_ACTIVATION==='enabled'&&(offer.status==='draft'||offer.status==='paused')&&<ActivateOfferButton key={'activate:'+offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} profileId={id} offer={offer}/>}
    {process.env.SERVICES_WEB_ENABLE_PROFESSIONAL_OFFER_WITHDRAWAL==='enabled'&&offer.status!=='archived'&&<WithdrawOfferButton key={offer.id+':'+offer.revision} kk={kk} csrf={page.csrf} profileId={id} offer={offer}/>}
   </article></li>)}</ul>}
  <nav aria-label={kk?'Қызметтер беттері':'Страницы услуг'}>
   {cursor&&<Link href={base}>{kk?'Бірінші бет':'Первая страница'}</Link>}
   {page.next_cursor&&<Link href={base+'?cursor='+encodeURIComponent(page.next_cursor)}>{kk?'Келесі бет':'Следующая страница'}</Link>}
  </nav>
 </main>;
}
