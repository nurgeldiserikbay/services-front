import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('frontend CI protects the cross-repository integration journey',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/^permissions:\n  contents: read$/m);
 assert.equal((workflow.match(/persist-credentials: false/g) ?? []).length,3,'all three checkouts must avoid persisted credentials');
 assert.match(workflow,/^    timeout-minutes: 30$/m);
 assert.match(workflow,/^concurrency:\n  group: .*github\.workflow.*github\.ref.*github\.event_name.*inputs\.backend_sha.*\n  cancel-in-progress: true$/m);
 // The full immutable checkout SHA is validated in backend-ci-pin.test.mjs.
 assert.match(workflow,/repository: nurgeldiserikbay\/services-back/);
 assert.match(workflow,/\s+path: services-back\n\s+persist-credentials: false/);
 assert.match(workflow,/repository: nurgeldiserikbay\/services-admin\n\s+ref: [0-9a-f]{40}\n\s+path: services-admin\n\s+persist-credentials: false/);
 assert.match(workflow,/pnpm --ignore-workspace install --frozen-lockfile/);
 assert.match(workflow,/Verify selected admin commit SHA/);
 const gates=['pnpm lint','pnpm test','npm run db:migrate','npm run db:seed:geo','Verify pinned backend admin HTTP boundary stays private','Verify guest and seller lifecycle HTTP boundaries deny anonymous calls','pnpm typecheck','pnpm build','Verify live search-to-profile journey'];
 // Unit tests run early to fail fast; PostgreSQL-backed checks precede build/E2E.
 assert.ok(workflow.indexOf('pnpm install --frozen-lockfile')<workflow.indexOf('pnpm lint'));
 assert.ok(workflow.indexOf('pnpm lint')<workflow.indexOf('pnpm test'));
 assert.match(workflow,/Frontend security lint/);
 assert.ok(workflow.indexOf('pnpm typecheck')<workflow.indexOf('pnpm build'));

 let previous=-1;
 for(const gate of gates){
  const index=workflow.indexOf(gate);
  assert.notEqual(index,-1,`Missing integration gate: ${gate}`);
  assert.ok(index>previous,`Integration gate out of order: ${gate}`);
  previous=index;
 }
 assert.match(workflow,/node apps\/web\/tests\/admin-api-boundary\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/request-lifecycle-boundary\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/public-profile-journey\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-default-off\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-enabled-denial\.e2e\.mjs/);
 assert.ok(workflow.indexOf('Verify enabled private BFF still rejects missing and forged sessions')>
  workflow.indexOf('Start isolated feature-enabled private BFF without real login'));
 assert.ok(workflow.includes('steps.enabled_private_denial_e2e.outcome'));
 assert.ok(workflow.includes('Enabled private BFF unauthorized proof rejection'));
 assert.match(workflow,/node apps\/web\/tests\/live-pwa-worker-isolation\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/live-chrome-accessibility\.e2e\.mjs/);
 assert.match(workflow,/node apps\/web\/tests\/live-chrome-sw-offline\.e2e\.mjs/);
 assert.ok(workflow.indexOf('Verify real Chrome PWA worker offline and private cache isolation')>
  workflow.indexOf('Start frontend production server'));
 assert.ok(workflow.indexOf('Verify real Chrome PWA worker offline and private cache isolation')<
  workflow.indexOf('Verify live search-to-profile journey'));
 assert.ok(workflow.indexOf('Verify mobile keyboard and landmarks in headless Chrome')>
  workflow.indexOf('Start frontend production server'));
 assert.ok(workflow.indexOf('Verify mobile keyboard and landmarks in headless Chrome')<
  workflow.indexOf('Verify live search-to-profile journey'));
 assert.ok(workflow.indexOf('Verify production service worker never intercepts private routes')>
  workflow.indexOf('Start frontend production server'));
 assert.ok(workflow.indexOf('Verify production service worker never intercepts private routes')<
  workflow.indexOf('Verify live search-to-profile journey'));
 assert.ok(workflow.indexOf('Start frontend production server')<
  workflow.indexOf('Verify private frontend BFF routes remain default-off over live HTTP'));
 assert.ok(workflow.indexOf('Verify private frontend BFF routes remain default-off over live HTTP')<
  workflow.indexOf('Verify live search-to-profile journey'));
 assert.ok(workflow.includes('curl --connect-timeout 2 --max-time 5 --cacert "$RUNNER_TEMP/api.crt" --fail --silent https://localhost:8443/v1/professions'));
 assert.doesNotMatch(workflow,/curl\s+--insecure\b/);
 const readinessProbes=workflow.split('\n').filter(line=>line.trimStart().startsWith('if curl '));
 assert.ok(readinessProbes.length>=5,'expected public, private, TLS and isolated-failure readiness probes');
 assert.ok(readinessProbes.every(line=>line.includes('curl --connect-timeout 2 --max-time 5')),
  'every readiness probe must have connection and total request deadlines');
 assert.match(workflow,/node apps\/web\/tests\/public-search-retry-failure\.e2e\.mjs/);
 assert.ok(workflow.includes('steps.search_failure_e2e.outcome'),
  'the real upstream outage gate must be reported');
});

test('CI summary includes all production private and browser acceptance smoke outcomes',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 for(const [id,label] of [
  ['private_bff_e2e','Private frontend BFF live HTTP E2E'],
  ['worker_isolation_e2e','Served worker isolation E2E'],
  ['chrome_mobile_e2e','Chrome mobile and keyboard smoke'],
  ['chrome_offline_e2e','Chrome service worker offline E2E'],
 ]){
  assert.ok(workflow.includes('id: '+id),'missing gate id '+id);
  assert.ok(workflow.includes('steps.'+id+'.outcome'),'unreported gate '+id);
  assert.ok(workflow.includes(label),'missing summary label '+label);
 }
 assert.match(workflow,/if: always\(\)/);
});

test('CI proves signed temporary seller web session reaches backend and is revoked',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/openssl rand -base64 32 > "\$RUNNER_TEMP\/services-private-bff-account-key"/);
 assert.match(workflow,/SERVICES_WEB_ACCOUNT_SESSION_KEY="\$\(cat "\$RUNNER_TEMP\/services-private-bff-account-key"\)"/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-signed-session\.e2e\.mjs/);
 assert.ok(workflow.indexOf('Verify signed web session reaches backend and revocation invalidates access')>
  workflow.indexOf('Start isolated feature-enabled private BFF without real login'));
 assert.ok(workflow.includes('steps.signed_seller_session_e2e.outcome'));
});

test('CI exercises real guest status capability allowlist and expiry against backend',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/SERVICES_ENABLE_GUEST_STATUS_HTTP=enabled/);
 assert.match(workflow,/GUEST_REQUEST_HMAC_KEY="\$\(cat "\$RUNNER_TEMP\/services-guest-capability-hmac-key"\)"/);
 assert.match(workflow,/SERVICES_WEB_GUEST_SESSION_KEY="\$\(cat "\$RUNNER_TEMP\/services-private-bff-guest-key"\)"/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-guest-status\.e2e\.mjs/);
 assert.ok(workflow.includes('steps.guest_status_proof_e2e.outcome'));
});

test('CI requires OTP bootstrap with provider disabled and no public verification',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/SERVICES_WEB_ENABLE_GUEST_OTP_START_HTTP=enabled/);
 assert.match(workflow,/SERVICES_WEB_ENABLE_GUEST_OTP_BFF=enabled/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-otp-bootstrap\.e2e\.mjs/);
 assert.ok(workflow.indexOf('Verify guest OTP bootstrap CSRF and unavailable-provider isolation')>
  workflow.indexOf('Start isolated feature-enabled private BFF without real login'));
 assert.ok(workflow.includes('steps.otp_bootstrap_e2e.outcome'));
 const backendFixture=workflow.split('      - name: Start isolated CI-only backend with captured completion OTP delivery\n')[1]?.split('\n      - name:')[0];
 assert.ok(backendFixture,'missing isolated OTP backend fixture');
 assert.match(backendFixture,/SERVICES_TEST_OTP_DELIVERY=fixture/);
 assert.match(backendFixture,/SERVICES_ENABLE_GUEST_OTP_HTTP=enabled/);
 assert.match(backendFixture,/node test\/guest-completion-ci-server\.mjs/);
 assert.ok(!workflow.replace(backendFixture,'').includes('SERVICES_ENABLE_GUEST_OTP_HTTP=enabled'));
 // Verification is allowed only in the isolated loopback guest UI fixture.
 const isolated=workflow.split('      - name: Start isolated feature-enabled guest completion Next.js BFF\n')[1]?.split('\n      - name:')[0];
 assert.ok(isolated,'missing isolated guest UI fixture');
 assert.match(isolated,/SERVICES_WEB_ENABLE_GUEST_OTP_VERIFY_HTTP=enabled/);
 assert.match(isolated,/--hostname 127\.0\.0\.1 --port 3003/);
 assert.ok(!workflow.replace(isolated,'').includes('SERVICES_WEB_ENABLE_GUEST_OTP_VERIFY_HTTP=enabled'));
});

test('guest creation and request-bound status are tested only with ephemeral CI secrets',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/SERVICES_ENABLE_GUEST_CREATE_HTTP=enabled/);
 assert.match(workflow,/SERVICES_WEB_ENABLE_GUEST_CREATE_HTTP=enabled/);
 assert.match(workflow,/services-guest-contact-encryption-key/);
 assert.match(workflow,/node apps\/web\/tests\/private-bff-guest-create-journey\.e2e\.mjs/);
 assert.ok(workflow.includes('steps.guest_create_status_e2e.outcome'));
 assert.ok(workflow.indexOf('Verify verified-test guest creation returns scoped status cookie')>
  workflow.indexOf('Start isolated feature-enabled private BFF without real login'));
});

test('Chrome outage retry accessibility gate requires isolated failed-API server',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 const browser=readFileSync(new URL('./live-chrome-accessibility.e2e.mjs',import.meta.url),'utf8');
 assert.ok(workflow.indexOf('Start isolated search-upstream-failure production frontend')<
  workflow.indexOf('Verify mobile keyboard and landmarks in headless Chrome'));
 assert.match(browser,/http:\/\/127\.0\.0\.1:3002/);
 assert.match(browser,/a\.retrySearch/);
 assert.match(browser,/Accessibility\.getFullAXTree/);
 assert.match(browser,/retryState\.width>=44&&retryState\.height>=44/);
});

test('Chrome lab Web Vitals baseline runs on live production server and is saved as an artifact',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 const script=readFileSync(new URL('./live-chrome-web-vitals.e2e.mjs',import.meta.url),'utf8');
 assert.ok(workflow.indexOf('Capture mobile Chrome lab web-vitals baseline')>
  workflow.indexOf('Start frontend production server'));
 assert.match(workflow,/node apps\/web\/tests\/live-chrome-web-vitals\.e2e\.mjs/);
 assert.match(workflow,/uses: actions\/upload-artifact@v4/);
 assert.match(workflow,/path: artifacts\/performance-baseline\.json/);
 assert.ok(workflow.includes('steps.chrome_perf_baseline.outcome'));
 for(const metric of ['first-contentful-paint','largest-contentful-paint','layout-shift']){
  assert.ok(script.includes(metric),'Chrome lab collector must measure '+metric);
 }
 assert.match(script,/unthrottled-ci-lab-baseline/);
 assert.match(script,/INP not measured/);
});

test('Lighthouse CI captures pinned mobile kk/ru reports without unmeasured score gates',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 const validator=readFileSync(new URL('./validate-lighthouse-reports.e2e.mjs',import.meta.url),'utf8');
 assert.ok(workflow.indexOf('Capture localized Lighthouse mobile audits')>
  workflow.indexOf('Start frontend production server'));
 assert.match(workflow,/lighthouse@13\.5\.0/);
 assert.match(workflow,/for attempt in 1 2 3; do/);
 assert.match(workflow,/grep -q 'NO_NAVSTART'/);
 assert.match(workflow,/\[ "\$attempt" = 3 \]/);
 assert.match(workflow,/test -s "artifacts\/lighthouse-\$locale-mobile\.json"/);
 assert.match(workflow,/--form-factor=mobile/);
 assert.match(workflow,/--only-categories=performance,accessibility,best-practices,seo/);
 assert.match(workflow,/node apps\/web\/tests\/validate-lighthouse-reports\.e2e\.mjs/);
 assert.match(workflow,/name: frontend-lighthouse-mobile-audits/);
 assert.match(workflow,/steps\.lighthouse_mobile\.outcome/);
 assert.ok(validator.includes("readFile('artifacts/lighthouse-'+locale+'-mobile.json'"), 'validator must load each locale report');
 assert.match(validator,/not field Core Web Vitals/);
 assert.doesNotMatch(workflow,/--only-categories=.*pwa/);
});

test('production runtime HTTP header gate runs before browser journeys and is reported',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 const script=readFileSync(new URL('./live-response-security-headers.e2e.mjs',import.meta.url),'utf8');
 const ready=workflow.indexOf('Start frontend production server');
 const headers=workflow.indexOf('Verify live production Next.js response security headers');
 const chrome=workflow.indexOf('Verify mobile keyboard and landmarks in headless Chrome');
 assert.ok(ready>=0&&headers>ready&&chrome>headers,'runtime headers must be checked after server startup and before Chrome');
 assert.match(workflow,/node apps\/web\/tests\/live-response-security-headers\.e2e\.mjs/);
 assert.match(workflow,/steps\.live_security_headers\.outcome/);
 assert.ok(script.includes("'/robots.txt'"),'runtime HTTP gate must exercise generated robots.txt');
 for(const rule of ['Disallow: ','Allow: ','/kk/account','/ru/seller',
   '/kk/professionals/','/ru/services/']){
   assert.ok(script.includes(rule),'runtime robots policy must protect '+rule);
 }
 for(const token of ['strict-transport-security','content-security-policy','x-frame-options',
   'cross-origin-opener-policy','permissions-policy','cache-control','service-worker-allowed']){
  assert.ok(script.includes(token),'missing live response header assertion: '+token);
 }
 assert.match(script,/not staging TLS|deployed staging TLS/);
});

test('private workspace live HTTP gate runs after isolated private BFF starts',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
 const script=readFileSync(new URL('./live-private-workspace-response.e2e.mjs',import.meta.url),'utf8');
 const start=workflow.indexOf('Start isolated feature-enabled private BFF without real login');
 const probe=workflow.indexOf('Verify private workspace denial and no-store over live HTTP');
 const tests=workflow.indexOf('Verify enabled private BFF still rejects missing and forged sessions');
 assert.ok(start>=0&&probe>start&&tests>probe,'live private workspace check must run after isolated instance startup');
 assert.match(workflow,/node apps\/web\/tests\/live-private-workspace-response\.e2e\.mjs/);
 assert.match(workflow,/steps\.private_workspace_http_e2e\.outcome/);
 for(const path of ['/kk/account/requests','/ru/account/requests','/kk/account/notifications',
   '/ru/account/notifications','/kk/account/devices','/ru/account/devices']){
  assert.ok(script.includes(path),'missing protected workspace route '+path);
 }
 for(const path of ['/kk/seller/requests','/ru/seller/requests']){
   assert.ok(script.includes(path),'missing anonymous seller shell check '+path);
 }
 assert.ok(script.includes('must not embed seller inbox or session data'),
   'seller shell must assert absence of private SSR payload');
 for(const requirement of ['no-store','noindex','set-cookie','PRIVATE_BFF_TEST_BASE_URL']){
  assert.ok(script.includes(requirement),'missing private workspace assertion '+requirement);
 }
});
