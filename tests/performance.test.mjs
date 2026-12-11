import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeDatabase,deploymentPool} from '../database.mjs';
import {loadAssets} from '../lib/media.mjs';
import {createApp} from '../server.mjs';

// Records every wire message and emulates a pg Pool configured with startup options.
function recordingPool({startup=true}={}){
 const messages=[];
 const client={
  async query(text,params){
   const sql=typeof text==='string'?text:text.text;
   messages.push(sql);
   if(/count\(\*\)/i.test(sql))return {rows:[{n:3}]};
   if(/^SELECT/i.test(sql))return {rows:[{id:'row-1',value:params?.[0]??null}]};
   return {rows:[],rowCount:1};
  },
  release(){}
 };
 const pool={connect:async()=>client,...(startup?{options:{options:'-c search_path=pg_catalog,blazezonex'}}:{})};
 return {pool,messages};
}

test('standalone Postgres reads and writes use ONE round trip (no BEGIN/SET/COMMIT wrapper)',async()=>{
 const {pool,messages}=recordingPool();
 const db=makeDatabase(null,pool);
 const row=await db.get('SELECT * FROM users WHERE id=?','u1');
 assert.equal(row.id,'row-1');
 await db.all('SELECT * FROM tournaments WHERE status=?','Published');
 await db.run('UPDATE users SET name=? WHERE id=?','A','u1');
 assert.equal(messages.length,3);
 assert.deepEqual(messages.map(m=>m.split(' ')[0]),['SELECT','SELECT','UPDATE']);
 assert.match(messages[0],/\$1/,'placeholders are converted to $n');
 assert.ok(!messages.some(m=>/^(BEGIN|COMMIT|SET)/.test(m)),'no per-read transaction chatter');
});

test('generic pools still receive hardened search_path once, and writes keep atomic advisory locking',async()=>{
 const {pool,messages}=recordingPool({startup:false});
 const db=makeDatabase(null,pool);
 await db.get('SELECT 1');
 assert.equal(messages[0],'SET search_path = pg_catalog, blazezonex');
 await db.get('SELECT 2');
 assert.equal(messages.filter(m=>m.startsWith('SET search_path')).length,1,'session init runs once');

 messages.length=0;
 await db.atomic(async()=>{await db.run('UPDATE users SET lft=1 WHERE id=?','u1');});
 assert.deepEqual(messages.map(m=>m.split(' ')[0]),['BEGIN','SELECT','UPDATE','COMMIT']);
 assert.match(messages[1],/pg_advisory_xact_lock\(764195,1\)/);

 messages.length=0;
 await assert.rejects(db.atomic(async()=>{await db.run('DELETE FROM sessions');throw new Error('boom');}),/boom/);
 assert.equal(messages.at(-1),'ROLLBACK');
});

test('deployment pool keeps warm connections, hardened startup search_path and strict TLS',()=>{
 const url='postgres://bzx_app:secret@db.example.com:5432/postgres';
 const pool=deploymentPool(url,undefined,{});
 try{
  assert.equal(pool.options.max,8);
  assert.equal(pool.options.idleTimeoutMillis,60000);
  assert.equal(pool.options.keepAlive,true);
  assert.match(pool.options.options,/search_path=pg_catalog,blazezonex/);
  assert.equal(pool.options.ssl.rejectUnauthorized,true);
 }finally{pool.end();}
 assert.throws(()=>deploymentPool(url+'?sslmode=require',undefined,{}),/TLS is enforced/);
});

test('responsive AVIF/WebP assets are versioned, immutable and far smaller than source JPEGs',()=>{
 const {assets,picture,decorative,version}=loadAssets();
 for(const file of ['fonts/space-grotesk-var.woff2','fonts/inter-var.woff2']){
  const font=assets.get('/'+file);
  assert.equal(font?.mime,'font/woff2');
  assert.ok(font.body.length>10000);
  assert.match(version(file),/^[a-f0-9]{10}$/);
 }
 const jpg=assets.get('/arena.jpg'),avif=[...assets.keys()].filter(k=>/^\/arena-\d+\.avif$/.test(k)).map(k=>assets.get(k));
 assert.equal(avif.length,3);
 for(const variant of avif)assert.ok(variant.body.length<jpg.body.length*0.6,`${variant.body.length} should be much smaller than JPEG`);
 const hero=picture('arena',{className:'hero-media',priority:true,position:'center 32%'});
 assert.match(hero,/<picture class="hero-media"/);
 assert.match(hero,/type="image\/avif"/);
 assert.match(hero,/fetchpriority="high"/);
 assert.match(hero,/640w/);
 assert.match(decorative('arena'),/^\/arena-1024\.webp\?v=[a-f0-9]{10}$/);
});

async function withApp(options,fn){
 const {server}=createApp(undefined,'',options);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{return await fn(`http://127.0.0.1:${server.address().port}`);}
 finally{server.close();}
}

test('anonymous burst cache avoids repeat queries but never caches sessions, secrets or stale writes',async()=>{
 // Instrument SQLite through a recording PG-like adapter backed by a real app is
 // covered elsewhere; here we count queries on a wrapped PG adapter over PGlite
 // semantics using a lightweight SQLite-backed pool shim.
 const {DatabaseSync}=await import('node:sqlite');
 const {readFileSync}=await import('node:fs');
 const sqlite=new DatabaseSync(':memory:');
 const {migrateSqlite}=await import('../lib/sqlite-migrate.mjs');
 migrateSqlite(sqlite,readFileSync(new URL('../schema.sql',import.meta.url),'utf8'),()=> 'ABC234');
 let queries=0;
 const pool={
  options:{options:'-c search_path=pg_catalog,blazezonex'},
  async connect(){
   return {
    async query(sql,params=[]){
     queries++;
     if(/^BEGIN|^COMMIT|^ROLLBACK|pg_advisory_xact_lock/.test(sql))return {rows:[]};
     let i=0;const text=sql.replace(/\$\d+/g,()=>'?');
     const rows=/^\s*SELECT/i.test(sql)?sqlite.prepare(text).all(...params):[];
     if(!/^\s*SELECT/i.test(sql))sqlite.prepare(text).run(...params);
     return {rows:rows.map(r=>({...r}))};
    },
    release(){}
   };
  }
 };
 await withApp({pool,adminEmail:'owner@example.org',anonTtl:120},async origin=>{
  const first=await fetch(origin+'/',{headers:{'accept-encoding':'gzip'}});
  assert.equal(first.status,200);
  assert.match(first.headers.get('server-timing'),/^app;/);
  const html=await first.text(); // undici transparently decodes gzip
  assert.match(html,/<picture class="hero-media"/);
  assert.ok(!html.includes('rel="preload" as="image" href="/arena.jpg"'));
  const afterFirst=queries;

  const second=await fetch(origin+'/');
  assert.match(second.headers.get('server-timing'),/^hit;/);
  assert.equal(queries,afterFirst,'repeat anonymous view performs zero database queries');

  // Any cookie bypasses the shared anonymous cache.
  await fetch(origin+'/',{headers:{cookie:'bzx='+'a'.repeat(64)}});
  assert.ok(queries>afterFirst,'session requests always hit the database');

  // Writes invalidate cached public pages immediately.
  await fetch(origin+'/'); // may be a hit
  const signup=await fetch(origin+'/signup',{method:'POST',headers:{origin},redirect:'manual',body:new URLSearchParams({email:'fast@example.org',name:'Fast',handle:'fastplayer',role:'player',password:'a proper test password'})});
  assert.equal(signup.status,303);
  const beforeFresh=queries;
  const fresh=await fetch(origin+'/');
  assert.ok(!String(fresh.headers.get('server-timing')).startsWith('hit;'),'write invalidates anonymous cache');
  assert.ok(queries>beforeFresh);

  // TTL expiry forces revalidation.
  await new Promise(resolve=>setTimeout(resolve,150));
  const expired=await fetch(origin+'/');
  assert.ok(!String(expired.headers.get('server-timing')).startsWith('hit;'),'expired entries are recomputed');
 });
 sqlite.close();
});

test('gzip dynamic HTML round-trips and HEAD/asset caching stay intact',async()=>{
 await withApp({},async origin=>{
  const res=await fetch(origin+'/login',{headers:{'accept-encoding':'gzip'}});
  assert.equal(res.headers.get('content-encoding'),'gzip');
  const loginHtml=await res.text();
  assert.match(loginHtml,/Welcome back/);
  const {version}=loadAssets();
  for(const file of ['fonts/space-grotesk-var.woff2','fonts/inter-var.woff2']){
   const url=`/fonts/${file.split('/').pop()}?v=${version(file)}`;
   assert.ok(loginHtml.split(url).length>=3,`${file} preload and @font-face must share one versioned URL`);
   const font=await fetch(origin+url,{headers:{'accept-encoding':'gzip, br'}});
   assert.equal(font.status,200);
   assert.equal(font.headers.get('content-type'),'font/woff2');
   assert.equal(font.headers.get('cache-control'),'public, max-age=31536000, immutable');
   assert.equal(font.headers.get('content-encoding'),null);
  }
  const asset=await fetch(origin+`/app.js?v=${version('app.js')}`,{headers:{'accept-encoding':'br'}});
  assert.equal(asset.status,200);
  assert.equal(asset.headers.get('cache-control'),'public, max-age=31536000, immutable');
  assert.equal(asset.headers.get('content-encoding'),'br');
  const reval=await fetch(origin+`/app.js?v=${version('app.js')}`,{headers:{'if-none-match':asset.headers.get('etag')}});
  assert.equal(reval.status,304);
  // Binary media is not precompressed: never label raw JPEG/WebP/AVIF bytes as gzip.
  for(const path of ['/arena.jpg','/arena-1024.webp','/arena-1024.avif']){
   const image=await fetch(origin+path,{headers:{'accept-encoding':'gzip, br'}});
   assert.equal(image.status,200);
   assert.equal(image.headers.get('content-encoding'),null,`${path} must not advertise a missing compressed body`);
   assert.ok((await image.arrayBuffer()).byteLength>10000);
  }
 });
});
