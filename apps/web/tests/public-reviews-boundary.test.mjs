import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
test('public review section is independently gated and uses validated seller profile IDs',()=>{
 const component=read('components/PublicReviews.tsx');
 assert.match(component,/SERVICES_WEB_ENABLE_PUBLIC_REVIEWS!=='enabled'/);
 assert.match(component,/getPublicSellerReviews\(kind,id\)/);
 assert.match(component,/items===null/);
 assert.doesNotMatch(component,/dangerouslySetInnerHTML|use client/);
 assert.match(read('app/[locale]/professionals/[slug]/page.tsx'),/<PublicReviews locale=\{locale\} kind="professional" id=\{profile.id\}/);
 assert.match(read('app/[locale]/organizations/[id]/page.tsx'),/<PublicReviews locale=\{locale\} kind="organization" id=\{organization.id\}/);
});
test('public reviews transport denies cacheable and oversized replies and overposted fields',()=>{
 const source=read('lib/api.ts').split('export async function getPublicSellerReviews(')[1];
 assert.match(source,/credentials:'omit'/);
 assert.match(source,/redirect:'error'/);
 assert.match(source,/cache:'no-store'/);
 assert.match(source,/bytes>400000/);
 assert.match(source,/payload.items.length>20/);
 assert.match(source,/comment,created_at,id,rating/);
 assert.doesNotMatch(source,/Authorization|Cookie:|Guest-Capability/);
});

test('public rating uses authoritative aggregate with legacy fallback',()=>{
 const source=read('lib/api.ts');
 assert.match(source,/\['items','items,rating'\]/);
 assert.match(source,/items.length!==Math.min\(r.count,20\)/);
 assert.match(source,/r.count===0\?r.average===null/);
 const component=read('components/PublicReviews.tsx');
 assert.match(component,/SERVICES_WEB_ENABLE_PUBLIC_REVIEW_RATING==='enabled'/);
 assert.match(component,/summary\?\.rating/);
 assert.match(component,/rating\.count/);
 assert.doesNotMatch(component,/\.reduce\(/);
});

test('public report UI keeps session and CSRF out of server-rendered public review cards',()=>{
 const component=read('components/PublicReviews.tsx');
 assert.match(component,/SERVICES_WEB_ENABLE_REVIEW_REPORTS==='enabled'/);
 assert.doesNotMatch(component,/cookies\(|readAccountWebSession|csrf|accountBearer/);
 const action=read('components/PublicReviewReportAction.tsx');
 assert.ok(action.includes('/api/account/review-report-session'));
 assert.ok(action.includes('reason_code:reason'));
 const session=read('app/api/account/review-report-session/route.ts');
 assert.ok(session.includes("get('sec-fetch-site')!=='same-origin'"));
 assert.ok(session.includes('await getAccountWebIdentity(cookie)'));
 assert.ok(session.includes('{csrf:session.csrf}'));
 const mutation=read('app/api/account/reviews/[id]/reports/route.ts');
 assert.ok(mutation.includes('authenticateAccountWebMutation(auth)'));
 assert.ok(mutation.includes('bytes>256'));
 assert.ok(mutation.includes('validReviewReportBody(body)'));
});
