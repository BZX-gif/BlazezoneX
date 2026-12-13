import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createApp} from '../server.mjs';

const password='a proper test password';

test('official events are a separate image-poster gallery, with visible signed-in navigation',async t=>{
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org',showExamples:false});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const request=(path,data=null,cookie='')=>fetch(origin+path,{redirect:'manual',headers:{origin,cookie},...(data?{method:'POST',body:new URLSearchParams(data)}:{})});
 const guest=await(await request('/official-events')).text();
 assert.match(guest,/Official events/);
 assert.match(guest,/Official in-game event posters/);
 assert.match(guest,/Official event posters will appear here/);
 assert.match(guest,/href="\/tournaments"/);
 assert.match(guest,/href="\/events"/);
 assert.doesNotMatch(guest,/Post an official event|Edit announcement|datetime-local/);
 assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='official_events'").get(),undefined,'posters need no event database');

 const signup=await request('/signup',{handle:'player',name:'player',email:'owner@example.org',role:'player',password});
 assert.equal(signup.status,303);const cookie=signup.headers.get('set-cookie').split(';')[0];
 const signedIn=await(await request('/official-events',null,cookie)).text();
 assert.match(signedIn,/class="account-link" href="\/dashboard"/);
 assert.match(signedIn,/action="\/logout"/);
 assert.match(signedIn,/In-game events/);
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/@media\(max-width:1280px\)[\s\S]*?\.js \.nav-toggle\{display:flex/);
 assert.match(css,/\.account,\.account-link,\.account \.inline\{visibility:visible;opacity:1\}/);
 const circuit=await(await request('/events')).text();
 assert.match(circuit,/BLAZEZONEX \/ COMMUNITY EVENT DESK/);
 assert.match(circuit,/href="\/official-events"/,'community calendar links clearly to the separate official poster gallery');
});
