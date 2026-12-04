import {PublicReviewReportAction} from './PublicReviewReportAction';
import {getPublicSellerReviews,type PublicReviewSummary} from '@/lib/api';
export async function PublicReviews({locale,kind,id}:{locale:'kk'|'ru';kind:'professional'|'organization';id:string}){
 if(process.env.SERVICES_WEB_ENABLE_PUBLIC_REVIEWS!=='enabled')return null;
 const kk=locale==='kk';
 let summary:PublicReviewSummary|null=null;
 try{summary=await getPublicSellerReviews(kind,id);}catch{/* distinguish failure from empty list */}
 const items=summary?.items??null;
 const rating=summary?.rating;
 const showReport=process.env.SERVICES_WEB_ENABLE_REVIEW_REPORTS==='enabled'&&process.env.SERVICES_WEB_ENABLE_ACCOUNT_SESSION_BFF==='enabled';
 const showRating=process.env.SERVICES_WEB_ENABLE_PUBLIC_REVIEW_RATING==='enabled';
 return <section aria-labelledby="public-reviews-heading" className="results">
  <h2 id="public-reviews-heading">{kk?'Пікірлер':'Отзывы'}</h2>
  {showRating&&rating&&<div className="resultItem" aria-label={kk?'Жалпы рейтинг':'Общий рейтинг'}>
   {rating.average===null?<p>{kk?'Бағалар әлі жоқ.':'Оценок пока нет.'}</p>:<><strong>{new Intl.NumberFormat(locale==='kk'?'kk-KZ':'ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(rating.average)} / 5</strong><p>{kk?'Пікірлер саны: ':'Количество отзывов: '}{rating.count}</p></>}
  </div>}
  {items===null?<p role="status">{kk?'Пікірлер уақытша қолжетімсіз.':'Отзывы временно недоступны.'}</p>:items.length===0?<p>{kk?'Жарияланған пікірлер жоқ.':'Нет опубликованных отзывов.'}</p>:<ul className="resultList">{items.map(item=><li key={item.id} className="resultItem">
   <p aria-label={(kk?'Баға: ':'Оценка: ')+item.rating+'/5'}><span aria-hidden="true">{'★'.repeat(item.rating)+'☆'.repeat(5-item.rating)}</span> {item.rating}/5</p>
   <time dateTime={item.created_at}>{item.created_at.slice(0,10)}</time>
   {item.comment!==null&&<p style={{overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>{item.comment}</p>}
   {showReport&&<PublicReviewReportAction reviewId={item.id} locale={locale}/>}
  </li>)}</ul>}
 </section>;
}
