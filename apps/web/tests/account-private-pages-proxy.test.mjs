import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/proxy.ts',import.meta.url),'utf8');
const pattern=new RegExp(source.match(/const PRIVATE_ACCOUNT_PATH = \/(.+)\/;/)[1]);

test('private account pages without a session cookie are answered 404 by the proxy',()=>{
 for(const path of ['/kk/account','/ru/account/','/kk/account/devices','/ru/account/profiles/1/preview','/kk/account/organizations/x/team'])
  assert.ok(pattern.test(path),path);
 for(const path of ['/kk/account/login','/ru/account/login/','/kk','/kk/services/1','/kk/accounting','/kk/account-x'])
  assert.ok(!pattern.test(path),path);
 assert.match(source,/request\.cookies\.has\(ACCOUNT_WEB_COOKIE\)/);
 assert.match(source,/status: 404/);
 assert.match(source,/<meta name="robots" content="noindex, nofollow">/,'404 page must stay noindex');
 assert.match(source,/'__Host-services_account_web'/);
 assert.match(readFileSync(new URL('../src/lib/account-web-session.server.ts',import.meta.url),'utf8'),
  /ACCOUNT_WEB_COOKIE='__Host-services_account_web'/,'cookie name must match the session module');
});
