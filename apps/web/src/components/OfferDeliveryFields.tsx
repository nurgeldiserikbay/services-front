'use client';
import {useEffect,useState} from 'react';
import {parseCountries,parseCities} from '@/lib/geography-catalog.mjs';

export type OfferDeliveryMode='online'|'at_location'|'at_customer'|'hybrid';
export type OfferDelivery={mode:OfferDeliveryMode;cityId:string};
type Country={id:string;name:string};
type City={id:string;name:string};

const MODES:OfferDeliveryMode[]=['online','at_location','at_customer','hybrid'];
const copy={
 kk:{mode:'Қызмет көрсету форматы',online:'Онлайн',at_location:'Менің мекенжайымда',at_customer:'Клиенттің мекенжайында',hybrid:'Аралас (онлайн және кездесу)',country:'Ел',city:'Қала',search:'Қала атауы',choose:'Таңдаңыз',loading:'Жүктелуде…',unavailable:'Қалалар тізімі қолжетімсіз',onlineHint:'Онлайн қызмет қала бойынша байланбайды.',cityHint:'Қызмет таңдалған қалада іздеуде көрсетіледі. Нақты мекенжай жарияланбайды.'},
 ru:{mode:'Формат оказания',online:'Онлайн',at_location:'У меня (по моему адресу)',at_customer:'С выездом к клиенту',hybrid:'Смешанный (онлайн и встреча)',country:'Страна',city:'Город',search:'Название города',choose:'Выберите',loading:'Загрузка…',unavailable:'Список городов недоступен',onlineHint:'Онлайн-услуга не привязана к городу.',cityHint:'Услуга будет видна в поиске по выбранному городу. Точный адрес не публикуется.'},
} as const;

/** Body fields the BFF accepts: nothing for online, delivery_mode + city_id otherwise. */
export function deliveryBody(value:OfferDelivery):Record<string,string>{
 return value.mode==='online'?{}:{delivery_mode:value.mode,city_id:value.cityId};
}
export function deliveryReady(value:OfferDelivery){
 return value.mode==='online'||/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.cityId);
}

/** Delivery format and city for an offer draft. Cities come from the public geography catalog only. */
export default function OfferDeliveryFields({kk,idPrefix,disabled,value,onChange}:{kk:boolean;idPrefix:string;disabled:boolean;value:OfferDelivery;onChange:(next:OfferDelivery)=>void}){
 const t=kk?copy.kk:copy.ru;
 const needsCity=value.mode!=='online';
 const [countries,setCountries]=useState<Country[]>([]);
 const [countryId,setCountryId]=useState('');
 const [cities,setCities]=useState<City[]>([]);
 const [query,setQuery]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 useEffect(()=>{
  if(!needsCity||countries.length)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   setBusy(true);setError(false);
   fetch('/api/geography/countries',{signal:controller.signal,cache:'no-store'})
    .then(r=>{if(!r.ok)throw Error('geography unavailable');return r.json();})
    .then((data:unknown)=>{if(controller.signal.aborted)return;const items=parseCountries(data) as Country[];setCountries(items);if(items.length===1)setCountryId(items[0].id);})
    .catch(()=>{if(!controller.signal.aborted)setError(true);})
    .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  },0);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[needsCity,countries.length]);
 useEffect(()=>{
  if(!needsCity||!countryId)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   setBusy(true);setError(false);
   const params=new URLSearchParams({country_id:countryId});
   if(query.trim())params.set('q',query.trim().slice(0,140));
   fetch('/api/geography/cities?'+params,{signal:controller.signal,cache:'no-store'})
    .then(r=>{if(!r.ok)throw Error('cities unavailable');return r.json();})
    .then((data:unknown)=>{if(!controller.signal.aborted)setCities(parseCities(data,countryId) as City[]);})
    .catch(()=>{if(!controller.signal.aborted)setError(true);})
    .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  },250);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[needsCity,countryId,query]);
 const selected=cities.some(c=>c.id===value.cityId);
 return <fieldset>
  <legend>{t.mode}</legend>
  <select id={idPrefix+'-mode'} aria-label={t.mode} value={value.mode} disabled={disabled} onChange={e=>onChange({mode:e.target.value as OfferDeliveryMode,cityId:e.target.value==='online'?'':value.cityId})}>
   {MODES.map(mode=><option key={mode} value={mode}>{t[mode]}</option>)}
  </select>
  {!needsCity&&<p>{t.onlineHint}</p>}
  {needsCity&&<>
   {countries.length>1&&<>
    <label htmlFor={idPrefix+'-country'}>{t.country}</label>
    <select id={idPrefix+'-country'} value={countryId} disabled={disabled} onChange={e=>{setCountryId(e.target.value);onChange({...value,cityId:''});}}>
     <option value="">{t.choose}</option>
     {countries.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
   </>}
   <label htmlFor={idPrefix+'-city-q'}>{t.search}</label>
   <input id={idPrefix+'-city-q'} maxLength={140} value={query} disabled={disabled||!countryId} onChange={e=>setQuery(e.target.value)}/>
   <label htmlFor={idPrefix+'-city'}>{t.city}</label>
   <select id={idPrefix+'-city'} required value={selected?value.cityId:''} disabled={disabled||!countryId} onChange={e=>onChange({...value,cityId:e.target.value})}>
    <option value="">{busy?t.loading:t.choose}</option>
    {cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
   </select>
   {error&&<p role="alert">{t.unavailable}</p>}
   <p>{t.cityHint}</p>
  </>}
 </fieldset>;
}
