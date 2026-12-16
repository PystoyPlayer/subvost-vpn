import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('iPhone instructions are visible above the invitation, with the store link below it', () => {
  const order = ['ios-invite', 'ios-first', 'ios-second', 'ios-code', 'download', 'ios-store', 'install'];
  let previous = -1;
  for (const id of order) {
    const current = html.indexOf(`id="${id}"`);
    assert.ok(current > previous, `missing or out of order: ${id}`);
    previous = current;
  }
  assert.match(html, /<a id="download" class="primary"/);
  assert.match(html, /<ol>\s*<li id="ios-first"><\/li>\s*<li id="ios-second"><\/li>\s*<\/ol>/);
});

test('both languages and old links use the real iOS invitation, without touching TV or unsupported versions', async t => {
  // Run the real route with an offline catalogue and only the result elements.
  const nodes = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag, id]) => [id, {
    hidden: /\bhidden\b/.test(tag), href: tag.match(/href="([^"]+)"/)?.[1],
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; }
  }]));
  const get = id => nodes.get(id);
  const browser = { navigator: { language: 'ru-RU' }, addEventListener() {} };
  const page = { hash: '#apple/ios/mobile' };
  const globals = { window: browser, location: page, document: {
      getElementById: get,
      querySelectorAll(selector) {
        assert.equal(selector, 'a[href$="files.html"]');
        return [];
      },
      querySelector(selector) {
        assert.equal(selector, '#android-install-conflict p');
        return null;
      }
    },
    fetch: async () => { throw new Error('offline'); } };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
    globalThis[key] = value;
  }
  async function visit(hash, language) {
    page.hash = hash;
    browser.navigator.language = language;
    await import('../app.mjs?' + language + hash);
  }

  for (const [hash, locale, action, noCode] of [
    ['#apple/ios/mobile', 'ru-RU', 'Открыть в TestFlight', 'Пригласительный код не нужен.'],
    ['#ipad/mobile', 'en-GB', 'Open in TestFlight', 'No invitation code needed.'],
    ['#ios/mobile', 'en', 'Open in TestFlight', 'No invitation code needed.']
  ]) {
    await visit(hash, locale);
    assert.equal(get('ios-invite').hidden, false);
    assert.equal(get('ios-invite').lang, locale.slice(0, 2));
    assert.match(get('ios-first').textContent, /TestFlight/);
    assert.match(get('ios-second').textContent, /Вернитесь|Return/);
    assert.ok(get('ios-second').textContent.includes(action));
    assert.equal(get('ios-code').textContent, noCode);
    assert.equal(get('download').textContent, action);
    assert.equal(get('download')['aria-describedby'], 'ios-code');
    assert.match(get('download').href, /^https:\/\/testflight\.apple\.com\/join\//);
    assert.equal(get('ios-store').hidden, false);
    assert.match(get('ios-store').href, /^https:\/\/apps\.apple\.com\//);
    assert.equal(get('install').hidden, true);
  }
  await visit('#apple/tvos/mobile', 'en');
  assert.equal(get('ios-invite').hidden, true);
  assert.equal(get('ios-store').hidden, true);
  assert.equal(get('install').hidden, false);
  assert.match(get('instruction').textContent, /Apple TV/);
  assert.equal(get('flight').hidden, false);
  assert.equal(get('download')['aria-describedby'], undefined);
  await visit('#apple/ios/unsupported', 'ru');
  assert.equal(get('ios-invite').hidden, true);
  assert.equal(get('ios-store').hidden, true);
  assert.equal(get('download').href, '#');
});
