import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {once} from 'node:events';
import {createApp} from '../server.mjs';

test('POST origin validation: same-origin null-origin navigation allowed, everything else blocked',async t=>{
 const {server,db}=createApp();server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const port=server.address().port,base=`http://127.0.0.1:${port}`;

 // Raw HTTP client: a browser navigation sends Origin: null with Sec-Fetch-Site: same-origin
 // and Sec-Fetch-Mode: navigate, and undici's fetch force-overrides sec-fetch-mode to 'cors',
 // so fetch cannot reproduce that request shape.
 const post=(path,{origin,site,mode,cookie,body=''}={})=>new Promise((resolve,reject)=>{
  const headers={'content-type':'application/x-www-form-urlencoded','content-length':Buffer.byteLength(body)};
  if(origin!==undefined)headers.origin=origin;
  if(site!==undefined)headers['sec-fetch-site']=site;
  if(mode!==undefined)headers['sec-fetch-mode']=mode;
  if(cookie)headers.cookie=cookie;
  const req=httpRequest({host:'127.0.0.1',port,path,method:'POST',headers},res=>{
   let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location,text}));
  });
  req.on('error',reject);req.end(body);
 });
 const form=o=>new URLSearchParams(o).toString();
 const navigate={site:'same-origin',mode:'navigate'};

 // Create the account used by the write attempts below.
 const signup=await fetch(base+'/signup',{redirect:'manual',method:'POST',body:form({handle:'navuser',role:'player',name:'Nav User',email:'navuser@example.org',password:'a proper test password'}),headers:{origin:base,'content-type':'application/x-www-form-urlencoded'}});
 assert.equal(signup.status,303);
 const cookie=signup.headers.get('set-cookie').split(';')[0];
 assert.equal(db.prepare('SELECT bio FROM users WHERE handle=?').get('navuser').bio,'');

 await t.test('same-origin navigation with Origin: null succeeds',async()=>{
  const r=await post('/profile',{origin:'null',...navigate,cookie,body:form({name:'Navigator',bio:'edited by navigation'})});
  assert.equal(r.status,303,r.text);
  assert.equal(r.location,'/dashboard?saved=1');
  const row=db.prepare('SELECT name,bio FROM users WHERE handle=?').get('navuser');
  assert.equal(row.name,'Navigator');
  assert.equal(row.bio,'edited by navigation');
 });

 await t.test('cross-site and non-navigation requests remain blocked',async()=>{
  const attempts=[
   {}, // no Origin header at all
   {origin:'https://evil.example'}, // classic cross-site POST
   {origin:'https://evil.example',site:'cross-site',mode:'navigate'}, // cross-site navigation with full fetch metadata
   {origin:'null'}, // bare Origin: null without navigation metadata
   {origin:'null',site:'cross-site',mode:'navigate'}, // cross-site navigation with an opaque origin
   {origin:'null',site:'same-site',mode:'navigate'}, // sibling-subdomain navigation
   {origin:'null',site:'same-origin',mode:'cors'}, // same-origin non-navigation (fetch/XHR)
  ];
  for(const attempt of attempts){
   const r=await post('/profile',{...attempt,cookie,body:form({name:'Attacker',bio:'pwned'})});
   assert.equal(r.status,403,`expected 403 for ${JSON.stringify(attempt)}, got ${r.status}`);
  }
  const row=db.prepare('SELECT name,bio FROM users WHERE handle=?').get('navuser');
  assert.equal(row.name,'Navigator');
  assert.equal(row.bio,'edited by navigation');
 });

 await t.test('cross-site navigation cannot create an account',async()=>{
  const r=await post('/signup',{origin:'https://evil.example',site:'cross-site',mode:'navigate',body:form({handle:'attacker',role:'player',name:'Attacker',email:'attacker@example.org',password:'a proper test password'})});
  assert.equal(r.status,403);
  assert.equal(db.prepare('SELECT count(*) n FROM users WHERE handle=?').get('attacker').n,0);
 });
});
