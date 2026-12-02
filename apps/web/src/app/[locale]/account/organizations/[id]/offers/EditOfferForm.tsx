'use client';
import {useRef,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import type {OwnProfessionalOffer,DraftOfferEdit} from '@/lib/account-session-transport.mjs';
const subscribe=()=>()=>{};
const client=()=>true;
const server=()=>false;
export default function EditOfferForm({kk,csrf,organizationId,offer}:{kk:boolean;csrf:string;organizationId:string;offer:OwnProfessionalOffer}){
 const ready=useSyncExternalStore(subscribe,client,server);
 const router=useRouter(),inFlight=useRef(false);
 const [title,setTitle]=useState(offer.title),[price,setPrice]=useState(offer.price_label??'');
 const [busy,setBusy]=useState(false),[stale,setStale]=useState(false),[message,setMessage]=useState('');
 const [saved,setSaved]=useState({title:offer.title,price:offer.price_label??'',revision:offer.revision});
 const changed=title.trim()!==saved.title||price.trim()!==saved.price;
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!ready||inFlight.current||stale||!['draft','paused'].includes(offer.status)||!changed||title.trim().length<3||title.trim().length>200||price.trim().length>160)return;
  const body:DraftOfferEdit={};
  if(title.trim()!==saved.title)body.title=title.trim();
  if(price.trim()!==saved.price)body.price_label=price.trim()||null;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/account/organizations/'+organizationId+'/offers/'+offer.id,{
    method:'PATCH',headers:{'Content-Type':'application/json','x-services-csrf':csrf,'If-Match':'"'+saved.revision+'"'},
    body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(response.status===200){
    const row:unknown=await response.json();
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='code,id,revision'||!('code' in row)||row.code!=='UPDATED'||!('id' in row)||row.id!==offer.id||!('revision' in row)||row.revision!==saved.revision+1)throw Error('Unconfirmed edit');
    const next={title:title.trim(),price:price.trim(),revision:saved.revision+1};
    setSaved(next);setTitle(next.title);setPrice(next.price);setMessage(kk?'Қызмет сақталды.':'Услуга сохранена.');router.refresh();
   }else if(response.status===409){setStale(true);setMessage(kk?'Қызмет өзгерген. Соңғы нұсқаны жүктеңіз.':'Услуга изменилась. Загрузите актуальную версию.');}
   else throw Error('Unconfirmed edit');
  }catch{setStale(true);setMessage(kk?'Нәтиже белгісіз. Қайта жібермей, бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу, не отправляя повторно.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <form onSubmit={submit}>
  <h3>{kk?'Қызметті өңдеу':'Редактирование услуги'}</h3>
  <label htmlFor={'edit-offer-title-'+offer.id}>{kk?'Қызмет атауы':'Название услуги'}</label>
  <input id={'edit-offer-title-'+offer.id} required minLength={3} maxLength={200} value={title} disabled={!ready||busy||stale} onChange={e=>setTitle(e.target.value)}/>
  <label htmlFor={'edit-offer-price-'+offer.id}>{kk?'Баға сипаттамасы':'Описание цены'}</label>
  <input id={'edit-offer-price-'+offer.id} maxLength={160} value={price} disabled={!ready||busy||stale} onChange={e=>setPrice(e.target.value)}/>
  <button type="submit" disabled={!ready||busy||stale||!changed||title.trim().length<3}>{kk?'Сақтау':'Сохранить'}</button>
  {stale&&<button type="button" onClick={()=>window.location.reload()}>{kk?'Жаңарту':'Обновить'}</button>}
  <p role="status" aria-live="polite">{message}</p>
 </form>;
}
