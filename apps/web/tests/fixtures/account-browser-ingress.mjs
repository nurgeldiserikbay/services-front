import http from 'node:http';
import https from 'node:https';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHmac,randomBytes} from 'node:crypto';
if(process.env.CI!=='true'||!process.env.RUNNER_TEMP)throw Error('CI only');
const temp=process.env.RUNNER_TEMP;
const key=Buffer.from(readFileSync(join(temp,'services-account-network-key'),'utf8').trim(),'base64');
if(key.length!==32)throw Error('invalid key');
const digest=randomBytes(32).toString('hex');
function proxy(req,res,port,headers){
 const upstream=http.request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers,timeout:15000},reply=>{
  if(port===3104&&req.method==='GET'&&/^\/v1\/me\/professional-profiles\/[0-9a-f-]+\/preview$/.test(req.url)){
   console.log('CI preview upstream boundary',JSON.stringify({status:reply.statusCode,cacheControl:reply.headers['cache-control']??null,contentType:reply.headers['content-type']??null}));
  }
  res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
 });
 upstream.on('timeout',()=>upstream.destroy());
 upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
 req.pipe(upstream);
}
https.createServer({key:readFileSync(join(temp,'api.key')),cert:readFileSync(join(temp,'api.crt'))},(req,res)=>proxy(req,res,3104,{...req.headers,host:'127.0.0.1:3104'})).listen(8446,'127.0.0.1');
http.createServer((req,res)=>{
 const headers={...req.headers,host:'127.0.0.1:3004'};
 delete headers['x-services-network-proof'];
 if(['POST','PATCH'].includes(req.method)&&headers.origin==='http://127.0.0.1:3014'&&headers['sec-fetch-site']==='same-origin'){
  if(['/api/account/otp/start','/api/account/otp/verify','/api/account/logout'].includes(req.url)||(req.method==='POST'&&(req.url==='/api/account/profiles'||new RegExp('^/api/account/profiles/[0-9a-f-]+/publish$').test(req.url)))||(req.method==='PATCH'&&/^\/api\/account\/profiles\/[0-9a-f-]+$/.test(req.url)))headers.origin='https://services.example.test';
  if(req.url==='/api/account/otp/start'){
   const ts=String(Date.now());
   headers['x-services-network-proof']='v1.'+digest+'.'+ts+'.'+createHmac('sha256',key).update('services-otp-network:v1\n'+digest+'\n'+ts).digest('hex');
  }
 }
 proxy(req,res,3004,headers);
}).listen(3014,'127.0.0.1');
