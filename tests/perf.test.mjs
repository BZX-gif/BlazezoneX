import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import http from 'node:http';
import {createApp} from '../server.mjs';

test('performance and delivery: gzip, conditional assets, preview seed, markup',async t=>{
 const {server,db}=createApp();server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});const origin=`http://127.0.0.1:${server.address().port}`;
 const get=(path,headers={})=>fetch(origin+path,{headers,redirect:'manual'});

 await t.test('HTML is gzip-compressed for capable clients',async()=>{
  const wire=await new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port:server.address().port,path:'/',headers:{'accept-encoding':'gzip'}},r=>{const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));}).on('error',reject);});
  assert.equal(wire.status,200);
  assert.equal(wire.headers['content-encoding'],'gzip');
  assert.match(wire.headers.vary||'',/accept-encoding/i);
  assert.equal(wire.headers['content-length'],String(wire.body.byteLength));
  assert.match(gunzipSync(wire.body).toString('utf8'),/BlazeZoneX/);
 });

 await t.test('plain clients receive identity encoding',async()=>{
  const r=await get('/tournaments',{'accept-encoding':'identity'});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-encoding'),null);
  assert.match(await r.text(),/Tournaments/);
 });

 await t.test('static assets are cached with ETag and revalidated with 304',async()=>{
  const first=await get('/app.js');
  assert.equal(first.status,200);
  assert.match(first.headers.get('cache-control')||'',/public/);
  const etag=first.headers.get('etag');
  assert.ok(etag,'asset must carry an ETag');
  await first.arrayBuffer();
  const second=await get('/app.js',{ 'if-none-match':etag });
  assert.equal(second.status,304);
  assert.equal((await second.arrayBuffer()).byteLength,0);
 });

 await t.test('delivery markup preloads the hero image and defers app.js',async()=>{
  const home=await get('/');
  const html=await home.text();
  assert.match(html,/<link rel="preload" as="image" href="\/arena\.jpg" fetchpriority="high">/);
  assert.match(html,/app\.js" defer>/);
  assert.match(html,/<script>document\.documentElement\.classList\.add\('js'\);<\/script>/);
  assert.match(home.headers.get('content-security-policy')||'',/script-src 'self' 'sha256-/);
  assert.doesNotMatch(html,/<script src="\/app\.js"><\/script>/);
 });

 await t.test('read-only preview ships sample activity only there',async()=>{
  const preview=createApp(':memory:','', {readOnly:true});
  preview.server.listen(0,'127.0.0.1');await once(preview.server,'listening');
  const base=`http://127.0.0.1:${preview.server.address().port}`;
  try{
   const home=await (await fetch(base+'/')).text();
   assert.match(home,/Read-only preview/);
   assert.match(home,/Night Owls/,'seeded squads appear on the homepage');
   const list=await (await fetch(base+'/tournaments')).text();
   assert.match(list,/Monsoon Clash Cup/,'seeded tournaments appear in the directory');
   assert.match(list,/Registration open/);
   const rankings=await (await fetch(base+'/rankings')).text();
   assert.match(rankings,/players\/riya/,'seeded players appear in rankings');
   const signup=await fetch(base+'/signup',{method:'POST',headers:{origin:base},body:new URLSearchParams({role:'player',name:'X',handle:'xhandle',email:'x@example.org',password:'a proper test password'})});
   assert.equal(signup.status,503,'preview stays read-only');
  }finally{
   preview.server.close();
   preview.db?.close?.();
  }
 });
});
