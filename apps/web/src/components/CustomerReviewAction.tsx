'use client';
import {useRef,useState,type FormEvent} from 'react';
import {useRequestMutationGate} from './RequestMutationGate';
type Target='professional'|'organization';
export function CustomerReviewAction({requestId,csrf,locale,verifiedTarget}:{requestId:string;csrf:string;locale:'kk'|'ru';verifiedTarget?:Target}){
 const kk=locale==='kk',gate=useRequestMutationGate(),sent=useRef(false);
 const [rating,setRating]=useState(0),[selectedTarget,setTarget]=useState<Target|''>(''),[comment,setComment]=useState('');
 const target=verifiedTarget??selectedTarget;
 const [status,setStatus]=useState<'idle'|'busy'|'submitted'|'rejected'|'unknown'>('idle');
 const locked=status!=='idle'||!!gate?.locked;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(locked||sent.current||!target||rating<1||rating>5||comment.length>3000||/[\u0000-\u001f\u007f]/.test(comment))return;
  if(gate&&!gate.acquire())return;
  sent.current=true;setStatus('busy');
  try{
   const response=await fetch('/api/account/requests/'+encodeURIComponent(requestId)+'/reviews',{
    method:'POST',headers:{'Content-Type':'application/json','X-Services-CSRF':csrf},
    body:JSON.stringify({target,rating,...(comment.trim()?{comment:comment.trim()}:{})}),
    credentials:'same-origin',cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(8000),
   });
   if([400,404,409].includes(response.status)){setStatus('rejected');return;}
   const payload=await response.json();
   if(response.status===201&&payload&&Object.keys(payload).sort().join(',')==='code,id,target'&&
    payload.code==='SUBMITTED'&&payload.target===target&&typeof payload.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.id))setStatus('submitted');
   else setStatus('unknown');
  }catch{setStatus('unknown');}
 }
 if(status==='submitted')return <p role="status" aria-live="polite">{kk?'Пікір модерацияға жіберілді.':'Отзыв отправлен на модерацию.'}</p>;
 return <form onSubmit={submit}>
  <fieldset disabled={locked}>
   <legend>{kk?'Пікір қалдыру':'Оставить отзыв'}</legend>
   {verifiedTarget?<p>{kk?'Қызмет көрсетуші: ':'Исполнитель: '}{verifiedTarget==='organization'?'Компания':kk?'Маман':'Специалист'}</p>:<label>{kk?'Қызмет көрсетуші':'Исполнитель'}
    <select required value={target} onChange={e=>setTarget(e.target.value as Target|'')}>
     <option value="">{kk?'Таңдаңыз':'Выберите'}</option>
     <option value="professional">{kk?'Маман':'Специалист'}</option>
     <option value="organization">{kk?'Компания':'Компания'}</option>
    </select>
   </label>}
   <fieldset><legend>{kk?'Баға':'Оценка'}</legend>
    {[1,2,3,4,5].map(value=><label key={value} style={{display:'inline-block',marginInlineEnd:8}}>
     <input type="radio" name={'rating-'+requestId} value={value} checked={rating===value} onChange={()=>setRating(value)} required aria-label={value+'/5'}/>
     <span aria-hidden="true">{'★'.repeat(value)}</span>
    </label>)}
   </fieldset>
   <label>{kk?'Пікір (міндетті емес)':'Комментарий (необязательно)'}
    <input type="text" maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)}/>
   </label>
   <p>{kk?'Жеке деректерді жазбаңыз. Пікір модерациядан өтеді.':'Не указывайте личные данные. Отзыв проходит модерацию.'}</p>
   <button type="submit" disabled={!target||rating===0}>{kk?'Жіберу':'Отправить'}</button>
  </fieldset>
  <p role="status" aria-live="polite">{status==='rejected'?(kk?'Пікір қабылданбады. Тапсырыс пен пікір күйін тексеріңіз.':'Отзыв не принят. Проверьте заказ и статус отзыва.'):status==='unknown'?(kk?'Нәтиже белгісіз. Қайта жібермей, күйін тексеріңіз.':'Результат неизвестен. Проверьте статус перед повторной отправкой.'):status==='busy'?(kk?'Жіберілуде…':'Отправка…'):null}</p>
 </form>;
}
