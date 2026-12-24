import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {JSDOM} from 'jsdom';
import handler,{createApp} from '../server.mjs';

test('Vercel entry point serves public pages without accepting ephemeral writes',async t=>{
 process.env.VERCEL='1';
 // Explicit env override for this test only; production defaults to maintenance ON.
 process.env.PLAYER_INTELLIGENCE_MAINTENANCE='false';
 const server=createServer(handler).listen(0,'127.0.0.1');
 t.after(()=>{server.close();delete process.env.VERCEL;delete process.env.PLAYER_INTELLIGENCE_MAINTENANCE;});
 await once(server,'listening');
 const base=`http://127.0.0.1:${server.address().port}`;
 const page=await fetch(base);
 assert.equal(page.status,200);
 assert.match(await page.text(),/Read-only preview/);
 assert.equal((await fetch(base+'/style.css')).status,200);
 const intelligence=await fetch(base+'/intelligence');assert.equal(intelligence.status,200);assert.match(await intelligence.text(),/INITIALIZE SCAN/);
 const invalid=await fetch(base+'/api/player-intelligence?uid=invalid');assert.equal(invalid.status,400);assert.equal(invalid.headers.get('cache-control'),'no-store');
 assert.equal((await fetch(base+'/api/player-intelligence?uid=1234')).status,400);
 assert.equal((await fetch(base+'/signup',{method:'POST'})).status,503);
});

test('link crawlers get a public, versioned JPEG and page-specific Open Graph and X cards without JavaScript',async t=>{
 const origin='https://play.example.org';
 const {server,db}=createApp(':memory:',origin);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const base=`http://127.0.0.1:${server.address().port}`;
 let image;
 for(const path of ['/','/tournaments?mode=Solo']){
  const page=await fetch(base+path,{headers:{'x-forwarded-host':'other.example.org'}});
  assert.equal(page.status,200);
  const {window}=new JSDOM(await page.text());
  const {head,title}=window.document;
  const og=key=>head.querySelector(`meta[property="og:${key}"]`).content;
  const twitter=key=>head.querySelector(`meta[name="twitter:${key}"]`).content;
  assert.equal(og('url'),origin+path.split('?')[0]);
  assert.equal(og('title'),title);
  assert.equal(twitter('title'),title);
  assert.equal(twitter('description'),og('description'));
  assert.equal(twitter('card'),'summary_large_image');
  assert.equal(og('image:type'),'image/jpeg');
  assert.equal(og('image:width'),'1200');
  assert.equal(og('image:height'),'630');
  assert.match(og('image:alt'),/BlazeZoneX/);
  assert.equal(twitter('image:alt'),og('image:alt'));
  image??=new URL(og('image'));
  assert.equal(og('image'),image.href);
  assert.equal(og('image:secure_url'),image.href);
  assert.equal(twitter('image'),image.href);
  window.close();
 }
 assert.equal(image.origin,origin);
 assert.match(image.search,/^\?v=[a-f0-9]{10}$/);
 const url=base+image.pathname+image.search;
 const probe=await fetch(url,{method:'HEAD'});
 assert.equal(probe.status,200);
 assert.equal(probe.headers.get('content-type'),'image/jpeg');
 const response=await fetch(url);
 assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/immutable/);
 const bytes=Buffer.from(await response.arrayBuffer());
 assert.equal(Number(probe.headers.get('content-length')),bytes.length);
 assert.equal(bytes.readUInt16BE(0),0xffd8);
 assert.ok(bytes.length<300_000,'keep the card small for messaging apps');
});
