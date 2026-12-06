import Link from 'next/link';
import type {PublicTeamCard} from '@/lib/companies.server';

/** Masters inside a company: only fields both sides agreed to, plus a link to the personal page. */
export default function PublicCompanyTeam({locale,cards}:{locale:'kk'|'ru';cards:PublicTeamCard[]}){
 if(cards.length===0)return null;
 const kk=locale==='kk';
 return <section aria-labelledby="company-team">
  <h2 id="company-team">{kk?'Команда':'Команда'}</h2>
  <ul>{cards.map(card=><li key={card.professional_id}><article>
   <h3>{card.display_name??card.title??(kk?'Маман':'Специалист')}</h3>
   {card.corporate_role&&<p>{card.corporate_role}</p>}
   {card.profession&&<p>{card.profession}</p>}
   {card.title&&card.display_name&&<p>{card.title}</p>}
   {card.about&&<p>{card.about}</p>}
   <p><Link href={'/'+locale+'/professionals/'+card.slug}>{kk?'Маманның жеке беті':'Личная страница специалиста'}</Link></p>
   <p>{kk?'Осы беттен жіберілген өтінім компанияға барады.':'Заявка с этой страницы уходит компании.'}</p>
  </article></li>)}</ul>
 </section>;
}
