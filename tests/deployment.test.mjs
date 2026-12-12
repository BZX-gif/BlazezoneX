import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import handler from '../server.mjs';

test('Vercel entry point serves public pages without accepting ephemeral writes',async t=>{
 process.env.VERCEL='1';
 const server=createServer(handler).listen(0,'127.0.0.1');
 t.after(()=>{server.close();delete process.env.VERCEL;});
 await once(server,'listening');
 const base=`http://127.0.0.1:${server.address().port}`;
 const page=await fetch(base);
 assert.equal(page.status,200);
 assert.match(await page.text(),/Read-only preview/);
 assert.equal((await fetch(base+'/style.css')).status,200);
 const intelligence=await fetch(base+'/intelligence');assert.equal(intelligence.status,200);assert.match(await intelligence.text(),/INITIALIZE SCAN/);
 const invalid=await fetch(base+'/api/player-intelligence?uid=invalid');assert.equal(invalid.status,400);assert.equal(invalid.headers.get('cache-control'),'no-store');
 assert.equal((await fetch(base+'/signup',{method:'POST'})).status,503);
});
