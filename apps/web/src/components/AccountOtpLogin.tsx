'use client';
import {useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import type {Locale} from '@/lib/i18n';
const copy={
 kk:{title:'Аккаунтқа кіру',signup:'Тіркелу',signin:'Кіру',email:'Электрондық пошта',phone:'Телефон',send:'Код алу',verify:'Растау',code:'Алты таңбалы код',error:'Операция орындалмады. Қайта көріңіз.',restart:'Жаңа код алу',busy:'Өңделуде…'},
 ru:{title:'Вход в аккаунт',signup:'Регистрация',signin:'Войти',email:'Электронная почта',phone:'Телефон',send:'Получить код',verify:'Подтвердить',code:'Шестизначный код',error:'Операция не выполнена. Повторите попытку.',restart:'Получить новый код',busy:'Обработка…'},
} as const;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function request(path:string,body?:object){
 const response=await fetch('/api/account/otp/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!response.ok)throw Error('unavailable');
 return await response.json();
}
export function AccountOtpLogin({locale,consent}:{locale:Locale;consent:{termsVersion:string;privacyVersion:string;termsText:string;privacyText:string}|null}){
 const t=copy[locale],router=useRouter();
 const [purpose,setPurpose]=useState<'SIGN_IN'|'SIGN_UP'>('SIGN_IN');
 const [channel,setChannel]=useState<'EMAIL'|'SMS'>('EMAIL');
 const [contact,setContact]=useState('');
 const [code,setCode]=useState('');
 const [challenge,setChallenge]=useState<{id:string;csrf:string}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [termsAccepted,setTermsAccepted]=useState(false),[privacyAccepted,setPrivacyAccepted]=useState(false);
 const locked=useRef(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(locked.current||(purpose==='SIGN_UP'&&(!consent||!termsAccepted||!privacyAccepted)))return;locked.current=true;setBusy(true);setError(false);
  try{
   if(challenge){
    const result=await request('verify',{challenge_id:challenge.id,channel,code,csrf_token:challenge.csrf,...(purpose==='SIGN_UP'&&consent?{terms_version:consent.termsVersion,privacy_version:consent.privacyVersion}:{})});
    if(result?.code!=='AUTHENTICATED')throw Error('unavailable');
    setCode('');setContact('');router.replace('/'+locale+'/account');router.refresh();
   }else{
    const boot=await request('bootstrap');
    if(typeof boot?.csrf_token!=='string'||!TOKEN.test(boot.csrf_token))throw Error('unavailable');
    const result=await request('start',{channel,contact:contact.trim(),purpose,locale,csrf_token:boot.csrf_token});
    if(typeof result?.challenge_id!=='string'||!UUID.test(result.challenge_id)||typeof result.csrf_token!=='string'||!TOKEN.test(result.csrf_token))throw Error('unavailable');
    setChallenge({id:result.challenge_id,csrf:result.csrf_token});setContact('');
   }
  }catch{setError(true);setCode('');}
  finally{locked.current=false;setBusy(false);}
 }
 return <section className="hero"><h1>{t.title}</h1><form className="searchForm" onSubmit={submit}>
 {!challenge?<fieldset disabled={busy}>
 <legend>{t.title}</legend>
 <label><input type="radio" name="purpose" checked={purpose==='SIGN_IN'} onChange={()=>setPurpose('SIGN_IN')} onClick={()=>setPurpose('SIGN_IN')}/>{t.signin}</label>
 {consent&&<label><input type="radio" name="purpose" checked={purpose==='SIGN_UP'} onChange={()=>setPurpose('SIGN_UP')} onClick={()=>setPurpose('SIGN_UP')}/>{t.signup}</label>}
 <label><input type="radio" name="channel" checked={channel==='EMAIL'} onChange={()=>{setChannel('EMAIL');setContact('');}}/>{t.email}</label>
 <label><input type="radio" name="channel" checked={channel==='SMS'} onChange={()=>{setChannel('SMS');setContact('');}}/>{t.phone}</label>
 <label htmlFor="account-contact">{channel==='EMAIL'?t.email:t.phone}</label>
 <input id="account-contact" type={channel==='EMAIL'?'email':'tel'} autoComplete={channel==='EMAIL'?'email':'tel'} value={contact} onChange={e=>setContact(e.target.value)} maxLength={254} required/>
 {purpose==='SIGN_UP'&&consent&&<>
 <details><summary>{locale==='kk'?'Пайдалану шарттары':'Условия использования'} ({consent.termsVersion})</summary><p style={{whiteSpace:'pre-wrap'}}>{consent.termsText}</p></details>
 <label><input type="checkbox" required checked={termsAccepted} onChange={e=>setTermsAccepted(e.target.checked)}/>{locale==='kk'?'Пайдалану шарттарын қабылдаймын':'Принимаю условия использования'}</label>
 <details><summary>{locale==='kk'?'Құпиялық саясаты':'Политика конфиденциальности'} ({consent.privacyVersion})</summary><p style={{whiteSpace:'pre-wrap'}}>{consent.privacyText}</p></details>
 <label><input type="checkbox" required checked={privacyAccepted} onChange={e=>setPrivacyAccepted(e.target.checked)}/>{locale==='kk'?'Құпиялық саясатын қабылдаймын':'Принимаю политику конфиденциальности'}</label>
 </>}
 </fieldset>:<><label htmlFor="account-code">{t.code}</label><input id="account-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)} required disabled={busy}/></>}
 <button type="submit" disabled={busy||(purpose==='SIGN_UP'&&(!termsAccepted||!privacyAccepted))}>{busy?t.busy:challenge?t.verify:t.send}</button>
 {error&&<p role="alert">{t.error}</p>}
 </form></section>;
}
