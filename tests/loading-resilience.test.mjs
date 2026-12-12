import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';

const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

async function waitFor(fn,timeout=1500){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(fn())return;await new Promise(resolve=>setTimeout(resolve,10));}
 assert.fail('Timed out waiting for browser state');
}

function hangingFetch(signals){
 return function(url,options){
  signals.push(options?.signal);
  return new Promise((resolve,reject)=>{
   const signal=options?.signal;
   if(signal)signal.addEventListener('abort',()=>{
    const error=new Error('Aborted');error.name='AbortError';reject(error);
   });
  });
 };
}

function browser(html,url,options={}){
 const errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',error=>errors.push(error));
 const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
 const w=dom.window;
 w.scrollTo=()=>{};
 w.matchMedia=query=>({matches:query.indexOf('hover')>=0,addEventListener(){},removeEventListener(){}});
 if(options.scaleTimers!==false){
  const realSetTimeout=w.setTimeout.bind(w);
  // Production deadlines are seconds; scale only those, leaving 90–160ms
  // intent/debounce timers and 1s countdown logic intact for the tests.
  w.setTimeout=(fn,ms,...args)=>realSetTimeout(fn,ms>=1000?10:ms,...args);
 }
 if(options.fetchImpl)w.fetch=options.fetchImpl;
 w.eval(script);
 return {w,dom,errors};
}

test('navigation prefetch deadlines abort, evict failures and release concurrency slots',async t=>{
 const signals=[];
 const {w,errors}=browser('<main id="content" tabindex="-1"><a id="slow" href="/slow">Slow page</a></main>',
  'https://example.test/',{fetchImpl:hangingFetch(signals)});
 t.after(()=>w.close());
 const link=w.document.getElementById('slow');
 // MAX_PREFETCH is 2. A third request proves inFlight was decremented and
 // the timed-out promise was removed from the cache, not merely rejected.
 for(let i=0;i<3;i++){
  link.dispatchEvent(new w.Event('focusin',{bubbles:true}));
  await waitFor(()=>signals.length===i+1);
  await waitFor(()=>signals[i]&&signals[i].aborted);
  await new Promise(resolve=>setTimeout(resolve,15));
 }
 assert.equal(signals.length,3);
 assert.deepEqual(errors,[]);
});

test('instant search deadlines replace the permanent searching state with a retry hint',async t=>{
 const signals=[];
 const html='<main id="content" tabindex="-1"></main><dialog id="search-dialog"><input id="command-q"><div data-search-results>Start typing</div></dialog>';
 const {w,errors}=browser(html,'https://example.test/',{fetchImpl:hangingFetch(signals)});
 t.after(()=>w.close());
 const input=w.document.getElementById('command-q'),results=w.document.querySelector('[data-search-results]');
 input.value='ab';input.dispatchEvent(new w.Event('input',{bubbles:true}));
 await waitFor(()=>/Instant search is unavailable/.test(results.textContent));
 assert.equal(signals.length,1);
 assert.equal(signals[0].aborted,true);
 assert.deepEqual(errors,[]);
});

test('player intelligence deadlines release the form and show a clear timeout',async t=>{
 const signals=[];
 const html='<main id="content" tabindex="-1"><div class="intel-page"><form data-intelligence-form action="/intelligence" method="get"><input name="uid" value="123456" required><button type="submit">Scan</button></form><p class="intel-status" data-intelligence-status role="status"></p><div data-intelligence-results></div></div></main>';
 const {w,errors}=browser(html,'https://example.test/intelligence',{fetchImpl:hangingFetch(signals)});
 t.after(()=>w.close());
 const form=w.document.querySelector('[data-intelligence-form]'),button=form.querySelector('button'),status=w.document.querySelector('[data-intelligence-status]');
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 await waitFor(()=>status.classList.contains('is-error')&&!form.hasAttribute('data-busy'));
 assert.match(status.textContent,/took too long/);
 assert.equal(button.disabled,false);
 assert.equal(signals.length,1);
 assert.equal(signals[0].aborted,true);
 assert.deepEqual(errors,[]);
});

test('a failed ordinary form submit is retryable after its busy window',async t=>{
 const html='<main id="content" tabindex="-1"><form id="plain" method="post" action="/login"><input name="email"><button type="submit">Sign in</button></form></main>';
 const {w,errors}=browser(html,'https://example.test/login',{fetchImpl:()=>new Promise(()=>{})});
 t.after(()=>w.close());
 const form=w.document.getElementById('plain'),button=form.querySelector('button');
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(form.hasAttribute('data-busy'),true);
 assert.equal(button.disabled,true);
 await waitFor(()=>!form.hasAttribute('data-busy')&&!button.disabled);
 assert.equal(button.textContent,'Sign in');
 const retry=new w.Event('submit',{bubbles:true,cancelable:true});
 form.dispatchEvent(retry);
 assert.equal(retry.defaultPrevented,false,'the stale busy guard must not block a retry');
 assert.deepEqual(errors,[]);
});

test('the server bounds stalled requests with one retryable 504 without breaking fast assets',async t=>{
 const pool={connect:()=>new Promise(()=>{})};
 const {server}=createApp(':memory:','',{pool,requestTimeoutMs:100});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();server.closeAllConnections?.();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const stalled=await fetch(origin+'/');
 assert.equal(stalled.status,504);
 assert.match(await stalled.text(),/taking too long/i);
 const asset=await fetch(origin+'/style.css');
 assert.equal(asset.status,200);
 assert.match(asset.headers.get('content-type'),/text\/css/);
 await asset.arrayBuffer();
});
