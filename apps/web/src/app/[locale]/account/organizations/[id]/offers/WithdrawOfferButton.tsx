'use client';
import {useRef,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import type {OwnProfessionalOffer,OfferWithdrawalAction} from '@/lib/account-session-transport.mjs';
const subscribe=()=>()=>{};
const client=()=>true;
const server=()=>false;
export default function WithdrawOfferButton({kk,csrf,organizationId,offer}:{kk:boolean;csrf:string;organizationId:string;offer:OwnProfessionalOffer}){
 const ready=useSyncExternalStore(subscribe,client,server);
 const router=useRouter(),inFlight=useRef(false);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[message,setMessage]=useState('');
 const action:OfferWithdrawalAction|null=offer.status==='published'?'pause':offer.status==='draft'||offer.status==='paused'?'archive':null;
 if(!action)return null;
 const label=action==='pause'?(kk?'Уақытша тоқтату':'Приостановить'):(kk?'Архивтеу':'Архивировать');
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
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='code,id,revision,status'||!('code' in row)||row.code!=='UPDATED'||!('id' in row)||row.id!==offer.id||!('revision' in row)||row.revision!==offer.revision+1||!('status' in row)||row.status!==(action==='pause'?'paused':'archived'))throw Error('Unconfirmed withdrawal');
    setMessage(kk?'Қызмет күйі өзгертілді.':'Статус услуги изменён.');setLocked(true);router.refresh();
   }else if(response.status===409){
    setLocked(true);setMessage(kk?'Белсенді міндеттемелер бар немесе қызмет өзгерген. Бетті жаңартыңыз.':'Есть активные обязательства или услуга изменилась. Обновите страницу.');
   }else throw Error('Unconfirmed withdrawal');
  }catch{setLocked(true);setMessage(kk?'Нәтиже белгісіз. Қайталамай, бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу без повторной отправки.');}
  finally{inFlight.current=false;setBusy(false);setConfirm(false);}
 }
 return <section aria-label={label}>
  {!confirm&&!locked&&<button type="button" disabled={!ready||busy} onClick={()=>setConfirm(true)}>{label}</button>}
  {confirm&&<div role="group" aria-label={kk?'Әрекетті растау':'Подтверждение действия'}>
   <p>{action==='pause'?(kk?'Қызметті уақытша тоқтатасыз ба?':'Приостановить услугу?'):(kk?'Қызмет архивтеледі. Осы интерфейс арқылы қалпына келтіру мүмкін емес.':'Услуга будет архивирована. Восстановление через этот интерфейс недоступно.')}</p>
   <p>{kk?'Белсенді тапсырыстар автоматты түрде жойылмайды.':'Активные заявки не отменяются автоматически.'}</p>
   <button type="button" disabled={busy||locked} onClick={submit}>{kk?'Растау':'Подтвердить'}</button>
   <button type="button" disabled={busy} onClick={()=>setConfirm(false)}>{kk?'Бас тарту':'Отмена'}</button>
  </div>}
  {locked&&<button type="button" onClick={()=>window.location.reload()}>{kk?'Жаңарту':'Обновить'}</button>}
  <p role="status" aria-live="polite">{message}</p>
 </section>;
}
