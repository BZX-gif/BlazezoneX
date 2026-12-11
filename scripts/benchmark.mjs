/* Reproducible SSR benchmark at realistic data volume.
 * Usage: node scripts/benchmark.mjs [appRoot=.]
 * - Seeds 400 users, 150 tournaments, ~10.8k results, 90 squads, 300 posts.
 * - Measures warm SQLite p50/p95 plus 80-request mixed concurrency.
 * - Simulates Postgres over PGlite with a WARM bounded pool (handshake only on
 *   new connections) and configurable network RTT per query message.
 *   BZX_PG_RTT=20 node scripts/benchmark.mjs   (default 20ms)
 */
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,unlinkSync,mkdirSync} from 'node:fs';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {PGlite} from '@electric-sql/pglite';

const root=resolve(process.argv[2]||'.');
const rttMs=Number(process.env.BZX_PG_RTT??20);
const handshakeMs=Number(process.env.BZX_PG_HANDSHAKE??rttMs*4);
const file=join(tmpdir(),`bzx-bench-${process.pid}.sqlite`);
for(const suffix of ['','-wal','-shm']){try{unlinkSync(file+suffix);}catch{}}

const sdb=new DatabaseSync(file);
sdb.exec(readFileSync(join(root,'schema.sql'),'utf8'));
const now=Date.now(),ins=sql=>sdb.prepare(sql);
const pw='00:'+'0'.repeat(128);
const iu=ins('INSERT INTO users(id,email,password,name,handle,role,org_name,org_status) VALUES(?,?,?,?,?,?,?,?)');
const it=ins('INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const ir=ins('INSERT INTO registrations(tid,uid) VALUES(?,?)');
const im=ins('INSERT INTO matches(id,tid,title,starts,room,kill_points,placement) VALUES(?,?,?,?,?,?,?)');
const ires=ins('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)');
const isq=ins('INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting) VALUES(?,?,?,?,?,?,?,?)');
const imem=ins('INSERT INTO members(sid,uid,status,invited) VALUES(?,?,?,0)');
const ip=ins('INSERT INTO posts(id,uid,body,created) VALUES(?,?,?,?)');
sdb.exec('BEGIN');
for(let i=0;i<400;i++)iu.run('u'+i,`u${i}@bench.test`,pw,'User '+i,'user'+i,i<12?'organizer':'player',i<12?'Org '+i:'',i<12?'approved':'none');
for(let i=0;i<150;i++){
 const tid='t'+i,owner='u'+(i%12),mode=['Solo','Duo','Squad'][i%3],status=i%5===0?'Completed':i%7===0?'Ongoing':'Published';
 const cap=mode==='Solo'?48:mode==='Duo'?24:12;
 const start=status==='Published'?now+86400000*(i%10+1):now-86400000*(i%10+1);
 it.run(tid,owner,'Bench Cup '+i,'Desc',mode,start,start-3600000,cap,'Fair',status,now-i*1000,'C'+String(i).padStart(5,'0'),0,mode==='Solo'?'solo':'teams');
 for(let r=0;r<Math.min(30,40-(i%15));r++)ir.run(tid,'u'+(20+(r+i*7)%350));
 if(status==='Completed')for(let m=0;m<3;m++){
  const mid='m'+i+'_'+m;im.run(mid,tid,'Match '+(m+1),now-86400000+m*3600000,'',1,'[12,9,8,7,6,5,4,3,2,1]');
  for(let r=0;r<24;r++)ires.run(mid,'u'+(20+(r+i*7)%350),r+1,r%6,12-r+(r%6),now,'u0');
 }
}
for(let i=0;i<90;i++){
 isq.run('sq'+i,'u'+(20+i),'Squad '+i,'Bench squad','English','Squad',4,1);
 for(let m=0;m<3;m++)imem.run('sq'+i,'u'+(20+(i+m)%300),'member');
}
for(let i=0;i<300;i++)ip.run('p'+i,'u'+(20+i%200),'Bench post '+i,now-i*60000);
sdb.exec('COMMIT');sdb.close();

const {createApp}=await import(pathToFileURL(join(root,'server.mjs')));
const stats=rows=>{
 const ms=rows.map(x=>x.ms).sort((a,b)=>a-b);
 return {status:rows[0].status,p50:+ms[Math.floor(ms.length*0.5)].toFixed(1),p95:+ms[Math.min(ms.length-1,Math.floor(ms.length*0.95))].toFixed(1),kb:+(rows[0].bytes/1024).toFixed(1)};
};
async function measure(origin,route,{n=25,fresh=true,cookie=''}={}){
 const out=[];
 for(let i=0;i<n;i++){
  const url=origin+route+(fresh?(route.includes('?')?'&':'?')+'_b='+i:'');
  const t0=performance.now();
  const res=await fetch(url,{headers:{'accept-encoding':'gzip',...(cookie?{cookie}:{})},redirect:'manual'});
  const buf=await res.arrayBuffer();
  out.push({ms:performance.now()-t0,status:res.status,bytes:buf.byteLength,timing:res.headers.get('server-timing')});
  if(res.status!==200)throw new Error(`${route} -> ${res.status}`);
 }
 return out;
}
const ROUTES=['/','/tournaments','/tournaments/t25','/squads','/rankings','/community'];

async function benchSqlite(){
 const {server}=createApp(file,'');
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin=`http://127.0.0.1:${server.address().port}`;
 console.log('\n=== SQLite warm · uncached SSR (400 users, 150 cups, 10.8k results) ===');
 for(const r of ROUTES)console.log(r.padEnd(20),JSON.stringify(stats(await measure(origin,r))));
 const anon=stats(await measure(origin,'/',{n:10,fresh:false}));
 console.log('/ (anon cache)     ',JSON.stringify(anon));
 const t0=performance.now();
 await Promise.all(Array.from({length:80},(_,i)=>fetch(origin+ROUTES[i%ROUTES.length]+'?_c='+i).then(r=>r.arrayBuffer())));
 const elapsed=performance.now()-t0;
 console.log(`80 mixed concurrent: ${elapsed.toFixed(0)}ms (${Math.round(80000/elapsed)} req/s)`);
 server.close();
}

// Minimal faithful pg.Pool model: idle clients are reused with no handshake,
// new clients pay TCP+TLS+auth, excess requests queue behind `max`.
function warmPool(pg,max){
 let created=0,handshakes=0,queryMsgs=0,inUse=0;
 const idle=[],waiters=[];
 const sleep=ms=>ms?new Promise(r=>setTimeout(r,ms)):Promise.resolve();
 const make=async()=>{
  handshakes++;await sleep(handshakeMs);
  return {query:async(q,p)=>{queryMsgs++;await sleep(rttMs);return pg.query(q,p);}};
 };
 return {
  options:{options:'-c search_path=pg_catalog,blazezonex'},
  stats:()=>({queryMsgs,handshakes}),
  reset(){queryMsgs=0;handshakes=0;},
  async connect(){
   if(idle.length){inUse++;return wrap(idle.pop());}
   if(created<max){created++;inUse++;return wrap(await make());}
   await new Promise(resolve=>waiters.push(resolve));
   inUse++;return wrap(idle.pop());
  }
 };
 function wrap(client){
  let released=false;
  return {query:client.query.bind(client),release(){
   if(released)return;released=true;inUse--;idle.push(client);
   const next=waiters.shift();if(next)next();
  }};
 }
}

async function benchPg(){
 const pg=new PGlite();
 const dir=join(root,'supabase','migrations');
 const sql=readdirSync(dir).filter(f=>f.endsWith('.sql')).sort().map(f=>readFileSync(join(dir,f),'utf8')).join('\n');
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated; BEGIN;'+sql+'COMMIT;');
 const seed=new DatabaseSync(file);
 for(const t of ['users','tournaments','registrations','matches','results','squads','members','posts']){
  const rows=seed.prepare(`SELECT * FROM ${t} LIMIT ${t==='results'?1500:100000}`).all();if(!rows.length)continue;
  const cols=Object.keys(rows[0]);
  await pg.exec('BEGIN');
  for(const row of rows)await pg.query(`INSERT INTO blazezonex.${t}(${cols.join(',')}) VALUES(${cols.map((_,i)=>'$'+(i+1)).join(',')})`,cols.map(c=>row[c]));
  await pg.exec('COMMIT');
 }
 seed.close();
 await pg.exec('SET ROLE bzx_app');
 // Equivalent of the startup packet options used by deploymentPool().
 await pg.exec('SET search_path = pg_catalog, blazezonex');
 const poolMax=Number(process.env.BZX_PG_POOL)||8;
 const pool=warmPool(pg,poolMax);
 const {server}=createApp(undefined,'',{pool});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin=`http://127.0.0.1:${server.address().port}`;
 console.log(`\n=== Postgres · warm pool(max=${poolMax}), RTT=${rttMs}ms/msg, new-connection handshake=${handshakeMs}ms ===`);
 for(const r of ROUTES){
  await fetch(origin+r+'?_warm=1').then(x=>x.arrayBuffer());
  pool.reset();
  const runs=await measure(origin,r,{n:7});
  const st=pool.stats();
  console.log(`${r.padEnd(20)} p50=${String(stats(runs).p50).padStart(6)}ms  p95=${String(stats(runs).p95).padStart(6)}ms  ${String(Math.round(st.queryMsgs/7)).padStart(2)} msgs/req  ${st.handshakes} handshakes`);
 }
 const t0=performance.now();pool.reset();
 await Promise.all(Array.from({length:40},(_,i)=>fetch(origin+ROUTES[i%ROUTES.length]+'?_x='+i).then(r=>r.arrayBuffer())));
 console.log(`40 mixed concurrent (cold anon URLs): ${(performance.now()-t0).toFixed(0)}ms, ${pool.stats().handshakes} handshakes`);
 server.close();await pg.close();
}

await benchSqlite();
await benchPg();
for(const suffix of ['','-wal','-shm']){try{unlinkSync(file+suffix);}catch{}}
