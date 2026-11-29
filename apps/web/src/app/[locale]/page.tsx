import Link from 'next/link';
import { notFound } from 'next/navigation';
import { dictionary, isLocale } from '@/lib/i18n';
import { getPublicProfessions, searchPublicMarketplace, type SearchItem, type SearchDeliveryMode, type SearchScope } from '@/lib/api';
import { GeographyPicker } from '@/components/GeographyPicker';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; scope?: string; country_id?: string; city_id?: string; profession_id?: string; delivery_mode?: string; cursor?: string }>;
};

export default async function Marketplace({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionary[locale];
  const { q: rawQ, scope: rawScope, country_id: rawCountryId, city_id: rawCityId, profession_id: rawProfessionId, delivery_mode: rawDeliveryMode, cursor: rawCursor } = await searchParams;
  const q = typeof rawQ === 'string' ? rawQ.slice(0, 180).trim() : '';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const countryId = typeof rawCountryId === 'string' && uuid.test(rawCountryId) ? rawCountryId : '';
  const cityId = countryId && typeof rawCityId === 'string' && uuid.test(rawCityId) ? rawCityId : '';
  const professionId = typeof rawProfessionId === 'string' && uuid.test(rawProfessionId) ? rawProfessionId.toLowerCase() : '';
  const deliveryMode: SearchDeliveryMode = rawDeliveryMode === 'at_location' || rawDeliveryMode === 'at_customer' || rawDeliveryMode === 'online' ? rawDeliveryMode : 'any';
  const scope: SearchScope = rawScope === 'city' && cityId ? 'city' :
    rawScope === 'country' && countryId ? 'country' : 'global';
  const cursor = typeof rawCursor === 'string' && rawCursor.length <= 512 && /^[A-Za-z0-9_-]+$/.test(rawCursor) ? rawCursor : '';
  const [professionDirectory, search] = await Promise.all([
    getPublicProfessions()
      .then(items => ({items, error: false}))
      .catch(() => ({items: [], error: true})),
    q
      ? searchPublicMarketplace(q, scope, {countryId, cityId}, undefined, cursor, professionId || undefined, deliveryMode)
          .then(result => ({result, error: false}))
          .catch(() => ({result: null, error: true}))
      : Promise.resolve({result: null, error: false}),
  ]);
  const professionOptions = professionDirectory.items;
  const hasSelectedProfession = professionOptions.some(item => item.id === professionId);
  const items: SearchItem[] = search.result?.items ?? [];
  const nextCursor: string | null = search.result?.next_cursor ?? null;
  const error = search.error;
  const hasSearchFilters = Boolean(q || countryId || cityId || professionId || deliveryMode !== 'any' || cursor);
  const localeLink = (next: 'kk' | 'ru', preserveCursor = true) => {
    const query = new URLSearchParams();
    if (q) query.set('q', q);
    query.set('scope', scope);
    if (countryId) query.set('country_id', countryId);
    if (cityId) query.set('city_id', cityId);
    if (professionId) query.set('profession_id', professionId);
    if (deliveryMode !== 'any') query.set('delivery_mode', deliveryMode);
    if (cursor && preserveCursor) query.set('cursor', cursor);
    const suffix = query.size ? '?' + query.toString() : '';
    return '/' + next + suffix;
  };
  const pageLink = (next: string) => {
    const query = new URLSearchParams();
    query.set('q', q);
    query.set('scope', scope);
    if (scope === 'country' && countryId) query.set('country_id', countryId);
    if (scope === 'city' && cityId) {
      query.set('city_id', cityId);
      if (countryId) query.set('country_id', countryId); // UI context; API sends only city_id.
    }
    if (professionId) query.set('profession_id', professionId);
    if (deliveryMode !== 'any') query.set('delivery_mode', deliveryMode);
    if (next) query.set('cursor', next);
    return '/' + locale + '?' + query.toString();
  };
  return (
    <main id="main-content" className="shell">
      <header className="header">
        <Link className="brand" href={'/' + locale}>{t.brand}<span className="brandDot">.</span></Link>
        <nav className="language" aria-label={t.languageNavigation}>
          {process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_UI==='enabled'&&process.env.SERVICES_WEB_ENABLE_ACCOUNT_LOGIN_BFF==='enabled'&&process.env.SERVICES_WEB_ENABLE_ACCOUNT_OTP_START_HTTP==='enabled'&&<Link href={'/'+locale+'/account/login'}>{locale==='kk'?'Кіру / Тіркелу':'Вход / Регистрация'}</Link>}
          <Link href={localeLink('kk')} aria-current={locale === 'kk' ? 'page' : undefined}>ҚАЗ</Link>
          <Link href={localeLink('ru')} aria-current={locale === 'ru' ? 'page' : undefined}>РУС</Link>
        </nav>
      </header>
      <section className="hero" aria-labelledby="headline">
        <p className="eyebrow">SERVICES / DISCOVERY</p>
        <h1 id="headline">{t.title}</h1>
        <p className="intro">{t.intro}</p>
        <form role="search" className="searchForm" action={'/' + locale} method="get">
          <label htmlFor="query">{t.searchLabel}</label>
          <div className="searchRow">
            <input type="search" enterKeyHint="search" autoComplete="off" id="query" aria-controls="results-list" aria-describedby="results-title" name="q" placeholder={t.searchPlaceholder} maxLength={180} defaultValue={q} />
            <button type="submit">{t.search}</button>
          </div>
          {professionOptions.length > 0 ? (
            <fieldset className="professionPicker">
              <legend>{t.profession}</legend>
              <select id="profession_id" name="profession_id" aria-label={t.profession} defaultValue={hasSelectedProfession ? professionId : ''}>
                <option value="">{t.allProfessions}</option>
                {professionOptions.map(option => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </select>
            </fieldset>
          ) : (
            <>
              {professionId && <input type="hidden" name="profession_id" value={professionId} />}
              {professionDirectory.error && <p role="status" className="professionError">{t.professionsUnavailable}</p>}
            </>
          )}
          <fieldset className="professionPicker">
            <legend>{t.deliveryFilter}</legend>
            <select id="delivery_mode" name="delivery_mode" aria-label={t.deliveryFilter} defaultValue={deliveryMode}>
              <option value="any">{t.anyDelivery}</option>
              <option value="at_location">{t.atLocation}</option>
              <option value="at_customer">{t.atCustomer}</option>
              <option value="online">{t.onlineDelivery}</option>
            </select>
          </fieldset>
          <GeographyPicker locale={locale} initialCountryId={countryId}
            initialCityId={cityId} initialScope={scope} />
          {hasSearchFilters && <Link className="clearFilters" href={'/' + locale}>{t.clearFilters}</Link>}
        </form>
      </section>
      <section id="results-list" className="results" aria-labelledby="results-title">
        <h2 id="results-title">{t.results}</h2>
        {!q && <p className="message">{t.waiting}</p>}
        {q && error && <div role="status" className="message">{t.unavailable} <a className="retrySearch" href={localeLink(locale, false)}>{t.retrySearch}</a></div>}
        {q && !error && items.length === 0 && <p role="status" className="message">{t.empty}</p>}
        {q && !error && items.length > 0 && <p role="status" aria-live="polite">{t.resultsOnPage(items.length)}</p>}
        {q && !error && items.length > 0 &&
          <ul className="resultList">{items.map(item => (
            <li key={item.kind + ':' + item.id} className="resultItem">
              {item.kind === 'professional' && item.slug ?
                <Link className="resultLink" href={`/${locale}/professionals/${encodeURIComponent(item.slug)}`}>{item.title}</Link> :
                item.kind === 'organization' ?
                <Link className="resultLink" href={`/${locale}/organizations/${encodeURIComponent(item.id)}`}>{item.title}</Link> :
                item.kind === 'offer' ?
                <Link className="resultLink" href={`/${locale}/services/${encodeURIComponent(item.id)}`}>{item.title}</Link> :
                <strong>{item.title}</strong>}
              <small>{t.resultKinds[item.kind]}</small>
              {item.is_sponsored && <span className="sponsored">{t.sponsored}</span>}
            </li>
          ))}</ul>}
        {q && !error && nextCursor && <nav aria-label={t.pagination} className="pagination">
          <Link href={pageLink(nextCursor)}>{t.nextPage}</Link>
        </nav>}
      </section>
      <footer>{t.footer}</footer>
    </main>
  );
}
