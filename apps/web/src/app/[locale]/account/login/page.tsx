import Link from 'next/link';
import {notFound} from 'next/navigation';
import {isLocale} from '@/lib/i18n';
import {AccountOtpLogin} from '@/components/AccountOtpLogin';
export const dynamic='force-dynamic';
export default async function LoginPage({params}:{params:Promise<{locale:string}>}){
 const {locale}=await params;
 if(!isLocale(locale)||process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_BFF!=='enabled'||process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_UI!=='enabled')notFound();
 return <main id="main-content" className="shell">
 <header className="header"><Link className="brand" href={'/'+locale}>Services<span className="brandDot">.</span></Link></header>
 <AccountOtpLogin locale={locale}/>
 </main>;
}
