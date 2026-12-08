'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {confirmedProfileMutation} from '@/lib/profile-mutation-ack.mjs';
export default function SubmitProfileModerationButton({id,version,csrf,kk}:{id:string;version:number;csrf:string;kk:boolean}){
 const router=useRouter();const inFlight=useRef(false);
 const [busy,setBusy]=useState(false),[stale,setStale]=useState(false),[message,setMessage]=useState('');
 async function submit(){
  if(inFlight.current||stale)return;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/account/profiles/'+id+'/submit-moderation',{
    method:'POST',headers:{'Content-Type':'application/json','x-services-csrf':csrf,'If-Match':'"'+version+'"'},
    body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(await confirmedProfileMutation(response,'moderation')){setMessage(kk?'Модерацияға жіберілді. Мақұлданғаннан кейін профильді жариялай аласыз.':'Отправлено на модерацию. После одобрения профиль можно будет опубликовать.');setStale(true);router.refresh();}
   else if(response.status===409){setStale(true);setMessage(kk?'Профиль өзгерген, толық емес немесе қаралып жатыр. Деректерді жаңартыңыз.':'Профиль изменён, не заполнен или уже на рассмотрении. Обновите данные.');}
   else {setStale(true);setMessage(kk?'Нәтиже белгісіз. Қайта жібермей, бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу, не отправляя повторно.');}
  }catch{setStale(true);setMessage(kk?'Нәтиже белгісіз. Қайта жібермей, бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу, не отправляя повторно.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <section aria-label={kk?'Модерация':'Модерация'}>
  <p>{kk?'Жариялау алдында профильді модератор тексереді.':'Перед публикацией профиль проверяет модератор.'}</p>
  <button type="button" disabled={busy||stale} onClick={submit}>{kk?'Модерацияға жіберу':'Отправить на модерацию'}</button>
  {stale&&<button type="button" onClick={()=>window.location.reload()}>{kk?'Жаңарту':'Обновить'}</button>}
  <p role="status" aria-live="polite">{message}</p>
 </section>;
}
