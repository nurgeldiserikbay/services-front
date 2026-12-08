'use client';
import {useState} from 'react';
import {useCompanyMutation,resultText,type MutationResult} from './useCompanyMutation';
import {RELATION_LABELS} from './labels';

const UUID=/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
type Relation=keyof typeof RELATION_LABELS.ru;

/**
 * The company pastes the master's public page link (or its id). The link
 * contains the profile id; nothing is looked up by name, so a company cannot
 * enumerate people.
 */
export default function InviteProfessionalForm({kk,csrf,organizationId}:{kk:boolean;csrf:string;organizationId:string}){
 const {busy,send}=useCompanyMutation(csrf);
 const [link,setLink]=useState('');
 const [relation,setRelation]=useState<Relation>('employee');
 const [result,setResult]=useState<MutationResult|null>(null);
 const profileId=UUID.exec(link)?.[0]?.toLowerCase()??null;
 const labels=kk?RELATION_LABELS.kk:RELATION_LABELS.ru;
 async function submit(event:React.FormEvent){
  event.preventDefault();
  if(!profileId||busy)return;
  const outcome=await send('/api/account/companies/'+organizationId+'/invites','POST',{professional_profile_id:profileId,relation_type:relation});
  setResult(outcome);
  if(outcome==='ok')setLink('');
 }
 return <form onSubmit={submit}>
  <h2>{kk?'Маманды шақыру':'Пригласить специалиста'}</h2>
  <label htmlFor="invite-link">{kk?'Маманның жария бетінің сілтемесі':'Ссылка на публичную страницу специалиста'}</label>
  <input id="invite-link" required value={link} disabled={busy} onChange={e=>setLink(e.target.value)} placeholder="https://…/professionals/pro-…"/>
  <label htmlFor="invite-relation">{kk?'Байланыс түрі':'Вид сотрудничества'}</label>
  <select id="invite-relation" value={relation} disabled={busy} onChange={e=>setRelation(e.target.value as Relation)}>
   {(Object.keys(labels) as Relation[]).map(r=><option key={r} value={r}>{labels[r]}</option>)}
  </select>
  <p>{kk?'Маман растағанша байланыс жария болмайды.':'Пока специалист не подтвердит, связь не будет видна публично.'}</p>
  <button type="submit" disabled={busy||!profileId}>{kk?'Шақыру':'Пригласить'}</button>
  <p role="status" aria-live="polite">{resultText(kk,result,kk?'Шақыру жіберілді.':'Приглашение отправлено.')}</p>
 </form>;
}
