import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {once} from 'node:events';
import {JSDOM} from 'jsdom';
import {createApp} from '../server.mjs';

const root = new URL('../public/', import.meta.url);

test('web app manifest is valid and its icons exist at the declared sizes', () => {
 const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
 assert.equal(manifest.display, 'standalone');
 assert.equal(manifest.start_url, '/');
 assert.equal(manifest.scope, '/');
 assert.ok(manifest.name && manifest.short_name);
 const sizes = manifest.icons.map(icon => icon.sizes);
 assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
 assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
 for (const icon of manifest.icons) {
  const file = new URL(icon.src.slice(1), root);
  assert.ok(existsSync(file), `missing icon ${icon.src}`);
  const header = readFileSync(file).subarray(16, 24);
  const [w, h] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  assert.equal(`${w}x${h}`, icon.sizes, `${icon.src} has the wrong pixel size`);
 }
});

test('service worker is install-only and never caches private responses', () => {
 const sw = readFileSync(new URL('sw.js', root), 'utf8');
 assert.match(sw, /addEventListener\('fetch'/);
 assert.match(sw, /respondWith\(fetch\(event\.request\)\)/);
 assert.doesNotMatch(sw, /caches\.|cache\.put|cache\.add/);
});

test('install prompt is served to signed-in players only, with manifest and CSP wiring', async t => {
 const {server, db} = createApp(':memory:', 'https://play.example.org');
 server.listen(0, '127.0.0.1'); await once(server, 'listening');
 t.after(() => { server.close(); db.close(); });
 const base = `http://127.0.0.1:${server.address().port}`;
 const origin = 'https://play.example.org';

 const anon = await fetch(base + '/');
 assert.equal(anon.status, 200);
 const anonDoc = new JSDOM(await anon.text()).window.document;
 assert.ok(anonDoc.querySelector('link[rel="manifest"]'), 'manifest link missing');
 assert.ok(anonDoc.querySelector('link[rel="apple-touch-icon"]'), 'apple touch icon missing');
 assert.equal(anonDoc.querySelector('[data-app-install]'), null, 'guests must not see the player install card');
 assert.match(anon.headers.get('content-security-policy'), /manifest-src 'self'/);

 const manifest = await fetch(base + '/manifest.webmanifest');
 assert.equal(manifest.status, 200);
 assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
 assert.equal((await fetch(base + '/sw.js')).status, 200);
 assert.equal((await fetch(base + '/icons/icon-192.png')).status, 200);

 const signup = await fetch(base + '/signup', {
  method: 'POST', redirect: 'manual', headers: {origin, 'content-type': 'application/x-www-form-urlencoded'},
  body: new URLSearchParams({handle: 'installer', role: 'player', name: 'installer', email: 'installer@example.org', password: 'a proper test password'}),
 });
 assert.equal(signup.status, 303);
 const cookie = signup.headers.get('set-cookie').split(';')[0];
 const home = await fetch(base + '/', {headers: {cookie}});
 const doc = new JSDOM(await home.text()).window.document;
 const card = doc.querySelector('[data-app-install]');
 assert.ok(card, 'signed-in player should get the install card');
 assert.ok(card.hasAttribute('hidden'), 'card starts hidden until app.js decides to show it');
 assert.ok(card.querySelector('[data-install-later]'));
});
