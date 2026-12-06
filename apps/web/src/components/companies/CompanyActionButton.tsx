'use client';
import {useState} from 'react';
import {useCompanyMutation,resultText,type MutationResult} from './useCompanyMutation';

/** One-click action with an empty JSON body (submit, accept, decline, end). */
export default function CompanyActionButton({kk,csrf,url,label,done,confirm}:{kk:boolean;csrf:string;url:string;label:string;done:string;confirm?:string}){
 const {busy,send}=useCompanyMutation(csrf);
 const [result,setResult]=useState<MutationResult|null>(null);
 const [armed,setArmed]=useState(false);
 async function run(){
  if(confirm&&!armed){setArmed(true);return;}
  setArmed(false);
  setResult(await send(url,'POST',{}));
 }
 return <span>
  <button type="button" onClick={run} disabled={busy}>{armed?confirm:label}</button>
  <span role="status" aria-live="polite"> {resultText(kk,result,done)}</span>
 </span>;
}
