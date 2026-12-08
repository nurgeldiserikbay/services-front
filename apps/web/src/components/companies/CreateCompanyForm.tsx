'use client';
import {useRef,useState} from 'react';
import {useCompanyMutation,resultText,type MutationResult} from './useCompanyMutation';

/** New companies start as drafts and become public only after verification. */
export default function CreateCompanyForm({kk,csrf}:{kk:boolean;csrf:string}){
 const {busy,send}=useCompanyMutation(csrf);
 const [name,setName]=useState('');
 const [slug,setSlug]=useState('');
 const [result,setResult]=useState<MutationResult|null>(null);
 const key=useRef<{value:string;for:string}|null>(null);
 const validSlug=/^[a-z0-9](?:[a-z0-9-]{1,158})[a-z0-9]$/.test(slug)&&!slug.includes('--');
 async function submit(event:React.FormEvent){
  event.preventDefault();
  if(busy||name.trim().length<2||!validSlug)return;
  const request=name.trim()+'|'+slug;
  if(key.current?.for!==request)key.current={value:crypto.randomUUID(),for:request};
  const outcome=await send('/api/account/companies','POST',{name:name.trim(),slug},{'Idempotency-Key':key.current.value});
  setResult(outcome);
  if(outcome==='ok'){setName('');setSlug('');key.current=null;}
 }
 return <form onSubmit={submit}>
  <h2>{kk?'Жаңа компания':'Новая компания'}</h2>
  <label htmlFor="company-name">{kk?'Атауы':'Название'}</label>
  <input id="company-name" required minLength={2} maxLength={200} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/>
  <label htmlFor="company-slug">{kk?'Сілтеме мекенжайы (латын, сандар, дефис)':'Адрес страницы (латиница, цифры, дефис)'}</label>
  <input id="company-slug" required minLength={3} maxLength={160} value={slug} disabled={busy} onChange={e=>setSlug(e.target.value.toLowerCase())}/>
  <p>{kk?'Компания тексеруден кейін ғана жарияланады.':'Компания станет публичной только после проверки.'}</p>
  <button type="submit" disabled={busy||name.trim().length<2||!validSlug}>{kk?'Компания құру':'Создать компанию'}</button>
  <p role="status" aria-live="polite">{resultText(kk,result,kk?'Компания жобасы құрылды.':'Черновик компании создан.')}</p>
 </form>;
}
