import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp} from '../server.mjs';

test('PostgreSQL migration and server routes under the restricted database role',async t=>{
 const db=new PGlite();
 const dir=new URL('../supabase/migrations/',import.meta.url);
 const files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort();
 const migrations=files.map(f=>readFileSync(new URL(f,dir),'utf8')).join('\n');
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; BEGIN;'+migrations+'COMMIT;');
 await db.exec('SET ROLE anon');
 await assert.rejects(db.query('SELECT * FROM blazezonex.users'),/permission denied/);
 await db.exec('SET ROLE bzx_app');
 const {server}=createApp(undefined,'',{pool:{connect:async()=>({query:db.query.bind(db),release(){}})}});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.close();await db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const request=(path,data,cookie='')=>fetch(origin+path,{redirect:'manual',headers:{origin,cookie},...(data?{method:'POST',body:new URLSearchParams(data)}:{})});
 for(const path of ['/','/squads?q=fire','/tournaments?organizer=test','/rankings','/community'])assert.equal((await request(path)).status,200,path);
 async function signup(handle,role){const response=await request('/signup',{email:handle+'@example.org',name:handle,handle,role,password:'a proper test password'});assert.equal(response.status,303);return response.headers.get('set-cookie').split(';')[0];}
 const organizer=await signup('organizer','organizer');const player=await signup('player','player');
 const future=h=>new Date(Date.now()+19800000+h*3600000).toISOString().slice(0,16);
 const draft=await request('/tournaments',{title:'Test cup',description:'Free event',mode:'Solo',starts:future(2),deadline:future(1),capacity:2,rules:'Play fair'},organizer);
 assert.equal(draft.status,303);const path=draft.headers.get('location').split('?')[0];
 assert.equal((await request(path+'/status',{status:'Published'},organizer)).status,303);
 assert.equal((await request(path+'/join',{},player)).status,303);
 assert.equal((await request(path+'/join',{},player)).status,409);
 assert.match(await (await request(path,undefined,player)).text(),/You are registered/);
 assert.equal((await request('/players/player')).status,200);
 assert.equal((await request('/community',{body:'Hello arena'},player)).status,303);
});
