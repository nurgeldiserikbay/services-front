'use client';
import {useState} from 'react';
import {useCompanyMutation,resultText,type MutationResult} from './useCompanyMutation';
import {FIELD_LABELS} from './labels';

type Field=keyof typeof FIELD_LABELS.ru;
const ORDER:Field[]=['display_name','profession','title','about'];

/**
 * Checkbox list used on both sides of the card: the master allows fields for
 * one company, the company selects among the allowed ones. Sends the current
 * revision as If-Match so a stale page cannot overwrite a newer choice.
 */
export default function CardFieldsForm({kk,csrf,url,revision,options,initial,bodyKey,role,heading,done}:{
 kk:boolean;csrf:string;url:string;revision:number;options:Field[];initial:Field[];bodyKey:'allowed_fields'|'selected_fields';
 role?:string|null;heading:string;done:string;
}){
 const {busy,send}=useCompanyMutation(csrf);
 const [chosen,setChosen]=useState<Field[]>(initial.filter(f=>options.includes(f)));
 const [roleText,setRoleText]=useState(role??'');
 const [result,setResult]=useState<MutationResult|null>(null);
 const labels=kk?FIELD_LABELS.kk:FIELD_LABELS.ru;
 const toggle=(field:Field)=>setChosen(c=>c.includes(field)?c.filter(f=>f!==field):ORDER.filter(f=>f===field||c.includes(f)));
 async function submit(event:React.FormEvent){
  event.preventDefault();
  const body:Record<string,unknown>={[bodyKey]:chosen};
  if(role!==undefined)body.corporate_role=roleText.trim()||null;
  setResult(await send(url,'PUT',body,{'If-Match':'"'+revision+'"'}));
 }
 return <form onSubmit={submit}>
  <fieldset>
   <legend>{heading}</legend>
   {options.length===0&&<p>{kk?'Таңдауға өрістер жоқ.':'Нет полей для выбора.'}</p>}
   {options.map(field=><label key={field}><input type="checkbox" checked={chosen.includes(field)} disabled={busy} onChange={()=>toggle(field)}/> {labels[field]}</label>)}
  </fieldset>
  {role!==undefined&&<><label htmlFor={url+'-role'}>{kk?'Компаниядағы рөлі':'Роль в компании'}</label>
   <input id={url+'-role'} maxLength={160} value={roleText} disabled={busy} onChange={e=>setRoleText(e.target.value)}/></>}
  <button type="submit" disabled={busy}>{kk?'Сақтау':'Сохранить'}</button>
  <span role="status" aria-live="polite"> {resultText(kk,result,done)}</span>
 </form>;
}
