// Disposable CI only; never imported by production application modules.
import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {writeFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {AppModule} from '../dist/modules/app.module.js';
import {AccountOtpDispatchService} from '../dist/modules/identity/account-otp-dispatch.service.js';
if(process.env.CI!=='true'||process.env.SERVICES_TEST_ACCOUNT_OTP_DELIVERY!=='fixture'||!process.env.RUNNER_TEMP)throw Error('CI only');
const db=new URL(process.env.DATABASE_URL??'');
if(db.hostname!=='127.0.0.1'||db.pathname!=='/services_test')throw Error('disposable database required');
const file=join(realpathSync(process.env.RUNNER_TEMP),'services-account-otp.json');
const app=await NestFactory.create(AppModule,{logger:false});
const dispatch=app.get(AccountOtpDispatchService);
if(!Object.hasOwn(dispatch,'provider'))throw Error('unexpected provider');
dispatch.provider={
 async deliver(message){
  if(message.channel!=='EMAIL'||!/^ci-account-[a-f0-9]+@example\.org$/.test(message.destination)||!['SIGN_UP','SIGN_IN'].includes(message.purpose))throw Error('synthetic contact required');
  writeFileSync(file,JSON.stringify({challengeId:message.challengeId,code:message.code,purpose:message.purpose}),{mode:0o600,flag:'w'});
  return {accepted:true,providerRef:'ci_account_delivery'};
 }
};
app.setGlobalPrefix('v1');
await app.listen(3104,'127.0.0.1');
