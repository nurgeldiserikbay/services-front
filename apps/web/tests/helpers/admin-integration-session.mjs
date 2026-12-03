import assert from 'node:assert/strict';
import {createCipheriv,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// CI-only fixture, never an authentication endpoint. Keys are generated per run.
export async function seedScopedAdmin(db,offer){
 assert.equal(process.env.CI,'true');
 const database=new URL(process.env.DATABASE_URL??'');
 assert.equal(database.hostname,'127.0.0.1');
 assert.equal(database.pathname,'/services_test');
 assert.match(offer,/^[0-9a-f-]{36}$/);
 const key=async name=>{
  const value=Buffer.from((await readFile(join(process.env.RUNNER_TEMP,'services-integration-admin-'+name+'-key'),'utf8')).trim(),'base64');
  assert.equal(value.length,32);return value;
 };
 const [pepper,cookieKey]=await Promise.all([key('hmac'),key('cookie')]);
 const token=randomBytes(32).toString('base64url');
 const tokenHash=createHmac('sha256',pepper).update('services-platform-admin-session:v1\0').update(token).digest('hex');
 const user=randomUUID(),staff=randomUUID(),session=randomUUID();
 await db.query('BEGIN');
 try{
  await db.query('INSERT INTO users(id) VALUES($1)',[user]);
  await db.query("INSERT INTO platform_admin_staff(id,user_id,role) VALUES($1,$2,'operator')",[staff,user]);
  await db.query('INSERT INTO platform_admin_grants(id,staff_id,scope) VALUES($1,$2,$3)',[randomUUID(),staff,'offer:'+offer]);
  await db.query("INSERT INTO platform_admin_sessions(id,staff_id,token_hash,mfa_verified_at,expires_at) VALUES($1,$2,$3,now()-interval '1 minute',now()+interval '10 minutes')",[session,staff,tokenHash]);
  await db.query("INSERT INTO platform_admin_totp_factors(staff_id,encrypted_secret,key_version,created_at,activated_at) VALUES($1,'integration-test-placeholder-encrypted-envelope','test-v1',now()-interval '4 minutes',now()-interval '3 minutes')",[staff]);
  await db.query('COMMIT');
 }catch(error){await db.query('ROLLBACK');throw error;}
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',cookieKey,iv);
 cipher.setAAD(Buffer.from('services-admin-bff-session:v1','utf8'));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify({token,expiresAt:Date.now()+600000}),'utf8'),cipher.final()]);
 const sealed=['v1',iv.toString('base64url'),encrypted.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
 const csrf=createHmac('sha256',cookieKey).update('services-admin-moderation-csrf:v1\0').update(sealed).digest('hex');
 return {staff,session,sealedCookie:sealed,readBackendQueue:()=>fetch('https://localhost:8447/v1/admin/moderation/cases',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'error'}),headers:{Cookie:'__Host-services-admin-session='+sealed,Origin:'http://localhost:3110','Sec-Fetch-Site':'same-origin','Content-Type':'application/json','x-services-admin-csrf':csrf},revoke:()=>db.query('UPDATE platform_admin_sessions SET revoked_at=now() WHERE id=$1',[session])};
}
