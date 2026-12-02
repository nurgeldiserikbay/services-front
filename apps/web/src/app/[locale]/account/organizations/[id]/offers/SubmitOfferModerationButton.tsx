'use client';
import {useRef,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import type {OwnProfessionalOffer} from '@/lib/account-session-transport.mjs';
const subscribe=()=>()=>{};
const client=()=>true;
const server=()=>false;
export default function SubmitOfferModerationButton({kk,csrf,organizationId,offer}:{kk:boolean;csrf:string;organizationId:string;offer:OwnProfessionalOffer}){
 const ready=useSyncExternalStore(subscribe,client,server);
 const router=useRouter(),inFlight=useRef(false);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[message,setMessage]=useState('');
 const action=offer.status==='draft'||offer.status==='paused'?'submit-moderation':null;
 if(!action)return null;
 const label=kk?'Модерацияға жіберу':'Отправить на модерацию';
 async function submit(){
  if(!action||!ready||!confirm||inFlight.current||locked)return;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/account/organizations/'+organizationId+'/offers/'+offer.id+'/'+action,{
    method:'POST',headers:{'Content-Type':'application/json','x-services-csrf':csrf,'If-Match':'"'+offer.revision+'"'},
    body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(response.status===200){
    const row:unknown=await response.json();
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='case_id,code,offer_id,offer_revision,state'||!('code' in row)||row.code!=='SUBMITTED'||!('case_id' in row)||typeof row.case_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.case_id)||!('offer_id' in row)||row.offer_id!==offer.id||!('offer_revision' in row)||row.offer_revision!==offer.revision||!('state' in row)||(row.state!=='triage'&&row.state!=='in_review'&&row.state!=='decision'))throw Error('Unconfirmed submission');
    setMessage(kk?'Қызмет модерацияға жіберілді.':'Услуга отправлена на модерацию.');setLocked(true);router.refresh();
   }else if(response.status===409){
    setLocked(true);setMessage(kk?'Өтінім бар немесе қызмет күйі өзгерген. Бетті жаңартыңыз.':'Заявка уже существует или состояние услуги изменилось. Обновите страницу.');
   }else throw Error('Unconfirmed submission');
  }catch{setLocked(true);setMessage(kk?'Нәтиже белгісіз. Қайталамай, бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу без повторной отправки.');}
  finally{inFlight.current=false;setBusy(false);setConfirm(false);}
 }
 return <section aria-label={label}>
  {!confirm&&!locked&&<button type="button" disabled={!ready||busy} onClick={()=>setConfirm(true)}>{label}</button>}
  {confirm&&<div role="group" aria-label={kk?'Әрекетті растау':'Подтверждение действия'}>
   <p>{kk?'Қызметтің осы нұсқасын модерацияға жібересіз бе?':'Отправить эту версию услуги на модерацию?'}</p>
   <p>{kk?'Өтінім қызметті автоматты түрде жарияламайды.':'Отправка заявки не публикует услугу автоматически.'}</p>
   <button type="button" disabled={busy||locked} onClick={submit}>{kk?'Растау':'Подтвердить'}</button>
   <button type="button" disabled={busy} onClick={()=>setConfirm(false)}>{kk?'Бас тарту':'Отмена'}</button>
  </div>}
  {locked&&<button type="button" onClick={()=>window.location.reload()}>{kk?'Жаңарту':'Обновить'}</button>}
  <p role="status" aria-live="polite">{message}</p>
 </section>;
}
