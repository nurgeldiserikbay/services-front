import Link from 'next/link';
import {notFound} from 'next/navigation';
import {isLocale} from '@/lib/i18n';
import {AccountOtpLogin} from '@/components/AccountOtpLogin';
export const dynamic='force-dynamic';
export default async function LoginPage({params}:{params:Promise<{locale:string}>}){
 const {locale}=await params;
 if(!isLocale(locale)||process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_UI!=='enabled')notFound();
 const termsVersion=process.env.ACCOUNT_CURRENT_TERMS_VERSION??'';
 const privacyVersion=process.env.ACCOUNT_CURRENT_PRIVACY_VERSION??'';
 const termsText=locale==='kk'?process.env.ACCOUNT_TERMS_TEXT_KK:process.env.ACCOUNT_TERMS_TEXT_RU;
 const privacyText=locale==='kk'?process.env.ACCOUNT_PRIVACY_TEXT_KK:process.env.ACCOUNT_PRIVACY_TEXT_RU;
 const consent=process.env.SERVICES_WEB_ENABLE_ACCOUNT_SIGNUP==='enabled'&&
  [termsVersion,privacyVersion].every(v=>/^[A-Za-z0-9._-]{1,40}$/.test(v))&&termsText?.trim()&&privacyText?.trim()
  ?{termsVersion,privacyVersion,termsText,privacyText}:null;
 return <main id="main-content" className="shell">
 <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link></header>
 <AccountOtpLogin locale={locale} consent={consent}/>
 </main>;
}
