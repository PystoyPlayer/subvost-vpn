import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { buildPublishedCatalog, RELEASES_URL } from '../lib/catalog.mjs';
import { MIRROR_ORIGIN } from '../lib/mirror.mjs';

const pages = 'https://pystoyplayer.github.io/subvost-vpn/';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const catalog = JSON.parse(read('catalog.json'));
const apk = buildPublishedCatalog(catalog.releases).find(b => b.os === 'android' && b.variant === 'mobile');
const copy = { source: apk.url, url: apk.url.replace(RELEASES_URL + '/download', MIRROR_ORIGIN + '/releases'),
  size: apk.size, sha256: apk.sha256 };

// Run the actual entry point at a result link. No request leaves the test.
async function openPage(t, base, snapshot = catalog) {
  const requests = [];
  const nodes = new Map();
  const fileList = { href: new URL('files.html', base).href };
  const hint = { textContent: 'скачайте APK с запасного сервера' };
  const document = {
    querySelectorAll(selector) {
      if (selector === 'a[href$="files.html"]') return [fileList];
      throw new Error(selector);
    },
    querySelector(selector) {
      if (selector === '#android-install-conflict p') return { lastChild: hint };
      throw new Error(selector);
    },
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, { removeAttribute(key) { delete this[key]; } });
      return nodes.get(id);
    }
  };
  const globals = {
    document, location: new URL('#android/mobile', base), window: { addEventListener() {} },
    localStorage: { getItem() { return null; } },
    async fetch(input) {
      const url = new URL(input, base);
      requests.push(url.origin + url.pathname);
      if (url.pathname.endsWith('/catalog.json') && snapshot) return { ok: true, json: () => snapshot };
      if (url.pathname === '/manifest.json') return { ok: true, json: () => ({ schema: 1, assets: [copy] }) };
      return { ok: false };
    }
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  await import('../app.mjs?' + encodeURIComponent(t.name));
  await setImmediate();
  return { requests, fileList, hint, get: document.getElementById };
}

test('Pages makes no request to the main site, even when a verified copy exists', async t => {
  const { requests, fileList, hint, get } = await openPage(t, pages);
  assert.deepEqual(requests, [pages + 'catalog.json']);
  assert.equal(get('download').href, apk.url);
  assert.equal(get('alternative').hidden, true);
  assert.equal(get('alternative').href, undefined);
  assert.equal(fileList.href, RELEASES_URL);
  assert.doesNotMatch(hint.textContent, /запасного сервера/);
  // GitHub links can still be split by Chrome, so the re-download hint must show on Pages too.
  assert.equal(get('android-redownload').hidden, false);
  assert.match(get('android-redownload').textContent, /^Если файл не устанавливается — скачайте его ещё раз/);
});

test('Pages still links to releases when both catalog sources fail', async t => {
  const { requests, get } = await openPage(t, pages, null);
  assert.deepEqual(requests.map(url => new URL(url).hostname), [new URL(pages).hostname, 'api.github.com']);
  assert.equal(get('download').href, RELEASES_URL);
});

test('Pages markup and the script-free fallback work under the project prefix', () => {
  const html = read('index.html');
  // rel=canonical names the main site but is never fetched; nothing else may point there.
  assert.ok(!html.replace(/<link rel="canonical"[^>]*>/, '').includes(MIRROR_ORIGIN));
  assert.equal(html.match(/href="\.\/files\.html"/g)?.length, 2);
  const fallback = read('files.html');
  assert.ok(!fallback.includes(MIRROR_ORIGIN));
  assert.ok(fallback.includes('href="' + RELEASES_URL + '"'));
  assert.ok(fallback.includes('content="0;url=' + RELEASES_URL + '"'));
  assert.ok(!read('style.css').includes(MIRROR_ORIGIN));
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(?:https:|#|\.\/$)/.test(path)) continue;
    const url = new URL(path, pages);
    assert.ok(url.href.startsWith(pages));
    assert.ok(read(url.pathname.slice(new URL(pages).pathname.length)).length);
  }
});

test('main site downloads Android from the checked copy, GitHub as the backup source', async t => {
  const { requests, fileList, hint, get } = await openPage(t, MIRROR_ORIGIN);
  assert.equal(fileList.href, MIRROR_ORIGIN + '/files.html');
  assert.match(hint.textContent, /запасного сервера/);
  assert.deepEqual(requests, [MIRROR_ORIGIN + '/catalog.json', MIRROR_ORIGIN + '/manifest.json']);
  assert.equal(get('download').href, copy.url);
  assert.equal(get('alternative').hidden, false);
  assert.equal(get('alternative').href, apk.url);
  assert.equal(get('alternative').textContent, 'Запасной источник: GitHub');
});
test('the main site stays the canonical address (canonical is never fetched)',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/<link rel="canonical" href="https:\/\/download\.subvost\.fun\/">/);
});
