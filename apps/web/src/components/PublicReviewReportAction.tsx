'use client';
import {useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import type {ReviewReportBody} from '@/lib/account-session-transport.mjs';

const reasons={
 PERSONAL_DATA:{kk:'Жеке деректер',ru:'Персональные данные'},
 ABUSE:{kk:'Қорлау',ru:'Оскорбления'},
 SPAM:{kk:'Спам',ru:'Спам'},
 UNVERIFIED_EXPERIENCE:{kk:'Расталмаған тәжірибе',ru:'Неподтверждённый опыт'},
 IRRELEVANT_CONTENT:{kk:'Қатысы жоқ мазмұн',ru:'Нерелевантный контент'},
} as const;
type Reason=ReviewReportBody['reason_code'];
type Status='idle'|'busy'|'submitted'|'conflict'|'session'|'unavailable';
export function PublicReviewReportAction({reviewId,locale}:{reviewId:string;locale:'kk'|'ru'}){
 const kk=locale==='kk',locked=useRef(false);
 const [open,setOpen]=useState(false),[reason,setReason]=useState<Reason|''>('');
 const [status,setStatus]=useState<Status>('idle');
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(locked.current||status!=='idle'||!reason)return;
  locked.current=true;setStatus('busy');
  try{
   const session=await fetch('/api/account/review-report-session',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
   if(session.status===404){setStatus('session');return;}
   if(session.status!==200){setStatus('unavailable');return;}
   const payload=await session.json();
   if(!payload||Object.keys(payload).join(',')!=='csrf'||typeof payload.csrf!=='string'||payload.csrf.length<32||payload.csrf.length>128){setStatus('unavailable');return;}
   const response=await fetch('/api/account/reviews/'+encodeURIComponent(reviewId)+'/reports',{
    method:'POST',headers:{'Content-Type':'application/json','X-Services-CSRF':payload.csrf},
    body:JSON.stringify({reason_code:reason}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
   });
   if(response.status===409){setStatus('conflict');return;}
   if(response.status!==201){setStatus('unavailable');return;}
   const receipt=await response.json();
   if(receipt&&Object.keys(receipt).sort().join(',')==='code,id'&&receipt.code==='SUBMITTED'&&typeof receipt.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receipt.id))setStatus('submitted');
   else setStatus('unavailable');
  }catch{setStatus('unavailable');}
 }
 return <div>
  {!open?<button type="button" onClick={()=>setOpen(true)}>{kk?'Шағымдану':'Пожаловаться'}</button>:status==='idle'||status==='busy'?<form onSubmit={submit}>
   <fieldset disabled={status==='busy'}>
    <legend>{kk?'Шағым себебі':'Причина жалобы'}</legend>
    <label>{kk?'Себепті таңдаңыз':'Выберите причину'}
     <select required value={reason} onChange={event=>{const value=event.target.value;setReason(Object.hasOwn(reasons,value)?value as Reason:'');}}>
      <option value="">{kk?'Таңдаңыз':'Выберите'}</option>
      {Object.entries(reasons).map(([code,label])=><option key={code} value={code}>{label[locale]}</option>)}
     </select>
    </label>
    <p>{kk?'Шағымды модератор қарайды. Рейтинг автоматты өзгермейді.':'Жалобу рассмотрит модератор. Рейтинг не меняется автоматически.'}</p>
    <button type="submit" disabled={!reason}>{kk?'Шағым жіберу':'Отправить жалобу'}</button>
    <button type="button" onClick={()=>setOpen(false)}>{kk?'Бас тарту':'Отмена'}</button>
   </fieldset>
  </form>:null}
  {status!=='idle'&&<p role="status" aria-live="polite">{status==='busy'?(kk?'Жіберілуде…':'Отправка…'):status==='submitted'?(kk?'Шағым қабылданды.':'Жалоба принята.'):status==='conflict'?(kk?'Бұл пікірге шағым жіберілген.':'Вы уже отправили жалобу на этот отзыв.'):status==='session'?(kk?'Шағымдану үшін аккаунтқа кіріңіз.':'Войдите в аккаунт, чтобы пожаловаться.'):(kk?'Нәтижені растау мүмкін болмады. Кейін тексеріңіз.':'Не удалось подтвердить результат. Проверьте позже.')}</p>}
  {status==='session'&&<Link href={'/'+locale+'/account/login'}>{kk?'Аккаунтқа кіру':'Войти в аккаунт'}</Link>}
 </div>;
}
