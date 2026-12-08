'use client';
import {useRef,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import type {ProfessionOption} from '@/lib/api';
import OfferDeliveryFields,{deliveryBody,deliveryReady,type OfferDelivery} from '@/components/OfferDeliveryFields';

const subscribe=()=>()=>{};
const client=()=>true;
const server=()=>false;

export default function CreateOfferForm({kk,csrf,organizationId,definitions}:{kk:boolean;csrf:string;organizationId:string;definitions:ProfessionOption[]}){
 const router=useRouter();
 const ready=useSyncExternalStore(subscribe,client,server);
 const [definition,setDefinition]=useState('');
 const [title,setTitle]=useState('');
 const [delivery,setDelivery]=useState<OfferDelivery>({mode:'online',cityId:''});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [uncertain,setUncertain]=useState(false);
 const inFlight=useRef(false);
 const attempt=useRef<{definition:string;title:string;delivery:string;key:string}|null>(null);
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  const name=title.trim();
  if(!ready||inFlight.current||!definitions.some(d=>d.id===definition)||name.length<3||name.length>200||!deliveryReady(delivery))return;
  const deliveryKey=JSON.stringify(deliveryBody(delivery));
  const same=attempt.current?.definition===definition&&attempt.current?.title===name&&attempt.current?.delivery===deliveryKey;
  if(uncertain&&!same)return;
  if(!same)attempt.current={definition,title:name,delivery:deliveryKey,key:crypto.randomUUID()};
  const current=attempt.current!;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/account/organizations/'+organizationId+'/offers',{
    method:'POST',headers:{'Content-Type':'application/json','x-services-csrf':csrf,'Idempotency-Key':current.key},
    body:JSON.stringify({definition_id:definition,title:name,...deliveryBody(delivery)}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(response.status===201){
    const row:unknown=await response.json();
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='code,id'||!('code' in row)||row.code!=='CREATED'||!('id' in row)||typeof row.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(row.id))throw Error('Unconfirmed creation');
    attempt.current=null;setUncertain(false);setTitle('');setDefinition('');setDelivery({mode:'online',cityId:''});router.refresh();
    setMessage(kk?'Қызмет жобасы жасалды. Ол әлі жарияланған жоқ.':'Черновик услуги создан. Он ещё не опубликован.');
   }else if(response.status===400||response.status===404||response.status===409){
    setMessage(kk?'Сұраныс қабылданбады. Қызметтің күйін тексеріңіз.':'Запрос отклонён. Проверьте состояние услуги.');
    // Retain any prior uncertain attempt; a later conflict does not prove rollback.
   }else throw Error('Unconfirmed creation');
  }catch{
   setUncertain(true);setMessage(kk?'Нәтиже белгісіз. Тек осы сұранысты қайталаңыз.':'Результат неизвестен. Повторите только этот запрос.');
  }finally{inFlight.current=false;setBusy(false);}
 }
 return <form onSubmit={submit}>
  <h3>{kk?'Жаңа қызмет жобасы':'Новый черновик услуги'}</h3>
  <label htmlFor={'offer-definition-'+organizationId}>{kk?'Қызмет түрі':'Вид услуги'}</label>
  <select id={'offer-definition-'+organizationId} required value={definition} disabled={!ready||busy||uncertain} onChange={e=>setDefinition(e.target.value)}>
   <option value="">{kk?'Таңдаңыз':'Выберите'}</option>
   {definitions.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
  </select>
  <label htmlFor={'offer-title-'+organizationId}>{kk?'Қызмет атауы':'Название услуги'}</label>
  <input id={'offer-title-'+organizationId} required minLength={3} maxLength={200} value={title} disabled={!ready||busy||uncertain} onChange={e=>setTitle(e.target.value)}/>
  <OfferDeliveryFields kk={kk} idPrefix={'offer-delivery-'+organizationId} disabled={!ready||busy||uncertain} value={delivery} onChange={setDelivery}/>
  <p>{kk?'Жоба көпшілікке көрінбейді.':'Черновик не виден публично.'}</p>
  <button type="submit" disabled={!ready||busy||!definition||title.trim().length<3||!deliveryReady(delivery)}>{busy?(kk?'Өңделуде…':'Обработка…'):uncertain?(kk?'Сұранысты қайталау':'Повторить запрос'):(kk?'Қызмет жобасын жасау':'Создать черновик услуги')}</button>
  <p role="status" aria-live="polite">{message}</p>
 </form>;
}
