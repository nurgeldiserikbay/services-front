import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');

const routes={
 'app/api/account/companies/route.ts':{flag:'SERVICES_WEB_ENABLE_COMPANIES',backend:"'/me/organizations'"},
 'app/api/account/companies/[id]/submit-moderation/route.ts':{flag:'SERVICES_WEB_ENABLE_COMPANIES',backend:"'/submit-moderation'"},
 'app/api/account/companies/[id]/invites/route.ts':{flag:'SERVICES_WEB_ENABLE_AFFILIATIONS',backend:"'/affiliation-invites'"},
 'app/api/account/companies/[id]/affiliations/[affiliationId]/end/route.ts':{flag:'SERVICES_WEB_ENABLE_AFFILIATIONS',backend:"'/end'"},
 'app/api/account/companies/[id]/professionals/[profileId]/view/route.ts':{flag:'SERVICES_WEB_ENABLE_COMPANY_TEAM',backend:"'/view'"},
 'app/api/account/affiliations/[id]/[action]/route.ts':{flag:'SERVICES_WEB_ENABLE_AFFILIATIONS',backend:"'/me/affiliations/'"},
 'app/api/account/affiliations/permissions/[profileId]/[organizationId]/route.ts':{flag:'SERVICES_WEB_ENABLE_COMPANY_TEAM',backend:"'/permissions'"},
};

test('every company mutation goes through the shared CSRF/origin guard behind its own flag',()=>{
 for(const [file,{flag,backend}] of Object.entries(routes)){
  const source=read(file);
  assert.match(source,new RegExp("companyMutation\\(request,\\['"+flag+"'\\]"),file);
  assert.ok(source.includes(backend),file+' forwards to '+backend);
  assert.match(source,/UUID\.test\(/,file+' validates ids');
  assert.doesNotMatch(source,/fetch\(/,file+' never calls the backend directly');
 }
});

test('shared guard: session cookie, CSRF, same origin, bounded JSON, no query, mapped errors',()=>{
 const source=read('lib/companies.server.ts');
 assert.match(source,/^import 'server-only';/);
 assert.match(source,/authenticateAccountWebMutation\(auth\)/);
 assert.match(source,/x-services-csrf/);
 assert.match(source,/new URL\(request\.url\)\.search/);
 assert.match(source,/byteLength>LIMIT/);
 assert.match(source,/credentials:'omit',redirect:'manual'/);
 assert.match(source,/status===401\|\|status===403\|\|status===404\)return reply\(404,'UNAVAILABLE'\)/);
 // The registry the backend enforces; the web never offers other fields.
 assert.match(source,/CARD_FIELDS=\['display_name','profession','title','about'\]/);
});

test('field and role updates require If-Match and the exact body keys',()=>{
 const view=read('app/api/account/companies/[id]/professionals/[profileId]/view/route.ts');
 assert.match(view,/exactKeys\(body,\['selected_fields'\],\['corporate_role'\]\)/);
 assert.match(view,/headers:\{'If-Match':match\}/);
 const permissions=read('app/api/account/affiliations/permissions/[profileId]/[organizationId]/route.ts');
 assert.match(permissions,/exactKeys\(body,\['allowed_fields'\]\)/);
 assert.match(permissions,/headers:\{'If-Match':match\}/);
 const action=read('app/api/account/affiliations/[id]/[action]/route.ts');
 assert.match(action,/\['accept','decline','end'\]\.includes\(action\)/);
});

test('company creation needs an Idempotency-Key and a safe slug',()=>{
 const source=read('app/api/account/companies/route.ts');
 assert.match(source,/request\.headers\.get\('idempotency-key'\)/);
 assert.match(source,/SLUG\.test\(slug\)/);
});

test('public company page shows the team only behind its flag and links each card to the personal page',()=>{
 const page=read('app/[locale]/organizations/[id]/page.tsx');
 assert.match(page,/SERVICES_WEB_ENABLE_COMPANY_TEAM==='enabled'\?await getPublicCompanyTeam/);
 const team=read('components/companies/PublicCompanyTeam.tsx');
 assert.match(team,/'\/professionals\/'\+card\.slug/);
 assert.match(team,/Заявка с этой страницы уходит компании/);
});
