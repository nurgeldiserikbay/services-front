'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';

export type MutationResult='ok'|'conflict'|'invalid'|'unavailable'|'unknown';

/** Same-origin JSON mutation with CSRF; refreshes server data on success. */
export function useCompanyMutation(csrf:string){
 const router=useRouter();
 const [busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 async function send(url:string,method:'POST'|'PUT',body:unknown,headers:Record<string,string>={}):Promise<MutationResult>{
  if(inFlight.current)return 'unknown';
  inFlight.current=true;setBusy(true);
  try{
   const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json','x-services-csrf':csrf,...headers},body:JSON.stringify(body)});
   if(response.status===200||response.status===201){router.refresh();return 'ok';}
   if(response.status===409)return 'conflict';
   if(response.status===400)return 'invalid';
   if(response.status===404)return 'unavailable';
   return 'unknown';
  }catch{return 'unknown';}
  finally{inFlight.current=false;setBusy(false);}
 }
 return {busy,send};
}

export function resultText(kk:boolean,result:MutationResult|null,ok:string){
 if(result===null)return '';
 return {
  ok,
  conflict:kk?'Қайшылық: бетті жаңартып, қайталаңыз.':'Конфликт: обновите страницу и повторите.',
  invalid:kk?'Деректерді тексеріңіз.':'Проверьте введённые данные.',
  unavailable:kk?'Қолжетімсіз.':'Недоступно.',
  unknown:kk?'Нәтиже белгісіз. Бетті жаңартыңыз.':'Результат неизвестен. Обновите страницу.',
 }[result];
}
