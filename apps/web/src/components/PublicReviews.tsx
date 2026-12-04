import {getPublicSellerReviews,type PublicReview} from '@/lib/api';
export async function PublicReviews({locale,kind,id}:{locale:'kk'|'ru';kind:'professional'|'organization';id:string}){
 if(process.env.SERVICES_WEB_ENABLE_PUBLIC_REVIEWS!=='enabled')return null;
 const kk=locale==='kk';
 let items:PublicReview[]|null=null;
 try{items=await getPublicSellerReviews(kind,id);}catch{/* distinguish failure from empty list */}
 return <section aria-labelledby="public-reviews-heading" className="results">
  <h2 id="public-reviews-heading">{kk?'Пікірлер':'Отзывы'}</h2>
  {items===null?<p role="status">{kk?'Пікірлер уақытша қолжетімсіз.':'Отзывы временно недоступны.'}</p>:items.length===0?<p>{kk?'Жарияланған пікірлер жоқ.':'Нет опубликованных отзывов.'}</p>:<ul className="resultList">{items.map(item=><li key={item.id} className="resultItem">
   <p aria-label={(kk?'Баға: ':'Оценка: ')+item.rating+'/5'}><span aria-hidden="true">{'★'.repeat(item.rating)+'☆'.repeat(5-item.rating)}</span> {item.rating}/5</p>
   <time dateTime={item.created_at}>{item.created_at.slice(0,10)}</time>
   {item.comment!==null&&<p style={{overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>{item.comment}</p>}
  </li>)}</ul>}
 </section>;
}
