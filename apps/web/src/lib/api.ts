export type SearchKind = 'professional' | 'organization' | 'offer';
export interface SearchItem {
  kind: SearchKind;
  id: string;
  title: string;
  is_sponsored: boolean;
  slug?: string | null;
}
export interface SearchResponse { items: SearchItem[]; next_cursor: string | null }
export interface ProfessionOption { id: string; code: string; name: string }
export type SearchScope = 'city' | 'country' | 'global';
export type SearchDeliveryMode = 'any' | 'at_location' | 'at_customer' | 'online';

/** Server-side only: never forward guest cookies or capabilities to public search. */
export async function searchPublicMarketplace(
  query: string,
  scope: SearchScope,
  location: {countryId?: string; cityId?: string} = {},
  signal?: AbortSignal,
  cursor?: string,
  professionId?: string,
  deliveryMode: SearchDeliveryMode = 'any',
): Promise<SearchResponse> {
  const rawBase = process.env.SERVICES_API_BASE_URL;
  if (!rawBase) throw new Error('SERVICES_API_BASE_URL not configured');
  const url = new URL(rawBase.replace(/\/$/, '') + '/search');
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('API origin must be HTTP(S)');
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('Production API must use HTTPS');
  if (query) url.searchParams.set('q', query.slice(0, 180));
  url.searchParams.set('scope', scope);
  if (scope === 'country' && location.countryId) url.searchParams.set('country_id',location.countryId);
  if (scope === 'city' && location.cityId) url.searchParams.set('city_id',location.cityId);
  url.searchParams.set('kind', 'all');
  if (!['any', 'at_location', 'at_customer', 'online'].includes(deliveryMode)) {
    throw new Error('Invalid delivery mode');
  }
  if (deliveryMode !== 'any') url.searchParams.set('delivery_mode', deliveryMode);
  if (professionId) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuid.test(professionId)) throw new Error('Invalid profession ID');
    url.searchParams.set('profession_id', professionId.toLowerCase());
  }
  if (cursor) {
    if (cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error('Invalid search cursor');
    url.searchParams.set('cursor', cursor);
  }
  const timeout = AbortSignal.timeout(5000);
  const response = await fetch(url, {
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Public search unavailable');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('items' in data) ||
      !Array.isArray(data.items) || data.items.length > 50 ||
      data.items.some((item: unknown) => !validItem(item)) ||
      !('next_cursor' in data) ||
      !(data.next_cursor === null || (typeof data.next_cursor === 'string' &&
        data.next_cursor.length <= 512 && /^[A-Za-z0-9_-]+$/.test(data.next_cursor)))) {
    throw new Error('Unexpected search response');
  }
  return data as SearchResponse;
}
/** Read the canonical public taxonomy; never invent fallback professions. */
export async function getPublicProfessions(): Promise<ProfessionOption[]> {
  return getPublicTaxonomy(getPublicApiUrl('/professions'));
}

export async function getPublicServiceDefinitions(professionId:string): Promise<ProfessionOption[]> {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(professionId))throw new Error('Invalid profession ID');
  const url=new URL(getPublicApiUrl('/service-definitions'));
  url.searchParams.set('profession_id',professionId.toLowerCase());
  return getPublicTaxonomy(url);
}
async function getPublicTaxonomy(url:URL|string): Promise<ProfessionOption[]> {
  const response = await fetch(url, {
    cache: 'no-store',
    headers: {Accept: 'application/json'},
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Public professions unavailable');
  const value: unknown = await response.json();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!Array.isArray(value) || value.length > 500) throw new Error('Invalid public professions response');
  const seen = new Set<string>();
  const items: ProfessionOption[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') throw new Error('Invalid public profession');
    const item = row as Record<string, unknown>;
    if (typeof item.id !== 'string' || !uuid.test(item.id) ||
        typeof item.code !== 'string' || item.code.trim().length === 0 || item.code.length > 96 || item.code.split('').some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) ||
        typeof item.name !== 'string' || item.name.trim().length === 0 || item.name.length > 200 || item.name.split('').some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) ||
        seen.has(item.id.toLowerCase())) {
      throw new Error('Invalid public profession');
    }
    seen.add(item.id.toLowerCase());
    items.push({id: item.id.toLowerCase(), code: item.code, name: item.name});
  }
  return items;
}
function validItem(value: unknown): value is SearchItem {
  if (!value || typeof value !== 'object') return false;
  const x = value as Record<string, unknown>;
  return (x.kind === 'professional' || x.kind === 'organization' || x.kind === 'offer')
    && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.is_sponsored === 'boolean'
    && (x.slug === undefined || x.slug === null || typeof x.slug === 'string');
}

export interface PublicOffer {
  id: string;
  title: string;
  delivery_mode: 'at_location' | 'at_customer' | 'online' | 'hybrid';
  price_label: string | null;
}
export interface PublicProfessional {
  id: string;
  profession_id: string;
  lifecycle_status: 'published';
  slug: string;
  title: string | null;
  offers: PublicOffer[];
}
export interface PublicOrganization {
  id: string;
  slug: string;
  name: string;
  status: 'active';
  offers: PublicOffer[];
}
export class PublicResourceNotFound extends Error {}

function getPublicApiUrl(path: string): URL {
  const raw = process.env.SERVICES_API_BASE_URL;
  if (!raw) throw new Error('Public API not configured');
  const url = new URL(raw.replace(/\/$/, '') + path);
  if (!['http:', 'https:'].includes(url.protocol) ||
    (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
    throw new Error('Public API origin must be HTTPS in production');
  }
  return url;
}
async function readPublicResource(path: string): Promise<unknown> {
  // No incoming cookies, authorization headers, or guest capabilities.
  const response = await fetch(getPublicApiUrl(path), {
    cache: 'no-store',
    headers: {Accept: 'application/json'},
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) throw new PublicResourceNotFound('Not published');
  if (!response.ok) throw new Error('Public resource unavailable');
  return response.json() as Promise<unknown>;
}
const hasObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
function validOffers(x: unknown): x is PublicOffer[] {
  return Array.isArray(x) && x.length <= 50 && x.every((o: unknown) =>
    hasObject(o) && typeof o.id === 'string' && typeof o.title === 'string' &&
    ['at_location','at_customer','online','hybrid'].includes(String(o.delivery_mode)) &&
    (o.price_label === null || typeof o.price_label === 'string'));
}
export async function getPublicProfessional(slug: string): Promise<PublicProfessional> {
  if (!/^[a-z0-9][a-z0-9-]{0,159}$/.test(slug)) throw new PublicResourceNotFound('Invalid slug');
  const value = await readPublicResource('/professionals/' + encodeURIComponent(slug));
  if (!hasObject(value) || typeof value.id !== 'string' ||
    typeof value.profession_id !== 'string' || value.lifecycle_status !== 'published' ||
    value.slug !== slug || (value.title !== null && typeof value.title !== 'string') ||
    !validOffers(value.offers)) throw new Error('Invalid public professional response');
  return {
    id:value.id, profession_id:value.profession_id, lifecycle_status:'published',
    slug, title:value.title, offers:value.offers,
  };
}
export async function getPublicOrganization(id: string): Promise<PublicOrganization> {
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(id)) throw new PublicResourceNotFound('Invalid id');
  const value = await readPublicResource('/organizations/' + encodeURIComponent(id));
  if (!hasObject(value) || value.id !== id || typeof value.slug !== 'string' ||
    typeof value.name !== 'string' || value.status !== 'active' || !validOffers(value.offers)) {
    throw new Error('Invalid public organization response');
  }
  return {id, slug:value.slug, name:value.name, status:'active', offers:value.offers};
}

export type PublicReview={id:string;rating:number;comment:string|null;created_at:string};
export type PublicReviewSummary={items:PublicReview[];rating:{count:number;average:number|null}|null};
export async function getPublicSellerReviews(kind:'professional'|'organization',id:string):Promise<PublicReviewSummary>{
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if(!['professional','organization'].includes(kind)||!uuid.test(id))throw new Error('Invalid seller');
 const url=getPublicApiUrl('/sellers/'+kind+'/'+id.toLowerCase()+'/reviews');
 if(url.username||url.password||url.search||url.hash)throw new Error('Invalid public API URL');
 const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
 const cache=response.headers.get('cache-control')??'',length=response.headers.get('content-length');
 if(response.status!==200||response.headers.has('content-range')||!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||/(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cache)||
 !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')||!response.body||
 length!==null&&(!/^\d+$/.test(length)||Number(length)>400000)){
  if(response.body)void response.body.cancel().catch(()=>{});
  throw new Error('Reviews unavailable');
 }
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 let raw='',bytes=0,complete=false;
 try{
  while(true){const {done,value}=await reader.read();if(done){complete=true;break;}
   bytes+=value.byteLength;if(bytes>400000)throw new Error('Reviews unavailable');
   raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();
 }finally{if(!complete)void reader.cancel().catch(()=>{});reader.releaseLock();}
 if(length!==null&&Number(length)!==bytes)throw new Error('Reviews unavailable');
 const payload:unknown=JSON.parse(raw);
 if(!hasObject(payload)||!['items','items,rating'].includes(Object.keys(payload).sort().join(','))||!Array.isArray(payload.items)||payload.items.length>20)throw new Error('Invalid review response');
 const seen=new Set<string>();
 const items=payload.items.map((row:unknown)=>{
  if(!hasObject(row)||Object.keys(row).sort().join(',')!=='comment,created_at,id,rating'||
   typeof row.id!=='string'||!uuid.test(row.id)||seen.has(row.id.toLowerCase())||
   typeof row.rating!=='number'||!Number.isInteger(row.rating)||row.rating<1||row.rating>5||
   !(row.comment===null||typeof row.comment==='string'&&row.comment.length<=3000)||
   typeof row.created_at!=='string'||!Number.isFinite(Date.parse(row.created_at))||new Date(row.created_at).toISOString()!==row.created_at)throw new Error('Invalid review response');
  seen.add(row.id.toLowerCase());return {id:row.id,rating:row.rating,comment:row.comment,created_at:row.created_at};
 });
 let rating:PublicReviewSummary['rating']=null;
 if(Object.hasOwn(payload,'rating')){
  const r=payload.rating;
  if(!hasObject(r)||Object.keys(r).sort().join(',')!=='average,count'||typeof r.count!=='number'||!Number.isSafeInteger(r.count)||r.count<0||items.length!==Math.min(r.count,20)||!(r.count===0?r.average===null:typeof r.average==='number'&&Number.isFinite(r.average)&&r.average>=1&&r.average<=5))throw new Error('Invalid public rating');
  rating={count:r.count,average:r.average as number|null};
 }
 return {items,rating};
}
