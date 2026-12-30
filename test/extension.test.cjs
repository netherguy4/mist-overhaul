const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

const root = join(__dirname, '../extension');
const read = name => readFileSync(join(root, name), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const { PORTRAIT_FILES, LOADING } = runInNewContext(`${read('assets.js')};({ PORTRAIT_FILES, LOADING })`);

test('все файлы расширения на месте', () => {
  const portraits = Object.values(PORTRAIT_FILES).flatMap(Object.values)
    .flatMap(path => [path, path.replace(/\.webm$/, '.webp')]);
  const screens = Object.values(LOADING.seasons).flatMap(season => Object.values(season.screens))
    .flatMap(({ path, thumb }) => [path, thumb]);
  const files = [...portraits, ...screens, LOADING.logo].map(path => `npc/${path}`)
    .concat(manifest.content_scripts.flatMap(({ js, css = [] }) => [...js, ...css]))
    .concat(Object.values(manifest.icons))
    .concat(JSON.parse(read('rules.json')).map(rule => rule.action.redirect.extensionPath.slice(1)));
  for (const file of files) assert.ok(existsSync(join(root, file)), file);
});

test('каталог совпадает с экранами, режимами показа и миниатюрами', () => {
  const rows = readFileSync(join(root, '../Loading screens/catalog.csv'), 'utf8').trim().split('\n').slice(1);
  const paths = new Set();
  assert.equal(rows.length, 103);
  for (const row of rows) {
    const [season, key, title, explicit] = row.split(';');
    const screen = LOADING.seasons[season].screens[key];
    assert.equal(screen.title, title);
    assert.equal(screen.explicit, explicit === '1');
    for (const file of [screen.path, screen.thumb]) {
      assert.ok(!paths.has(file), file);
      paths.add(file);
    }
  }
  assert.equal(Object.values(LOADING.seasons).flatMap(({ screens }) => Object.keys(screens)).length, rows.length);
});

test('в каждом наборе есть обычные и откровенные экраны', () => {
  for (const [season, { screens }] of Object.entries(LOADING.seasons)) {
    const kinds = new Set(Object.values(screens).map(({ explicit }) => explicit));
    assert.equal(kinds.size, 2, season);
  }
});

function seasonAt(iso) {
  const code = read('content.js').match(/ {2}const DAY = [\s\S]*?const currentSeasons = .*;/)[0];
  class Clock extends Date {
    static now() { return Date.parse(iso); }
  }
  return runInNewContext(`(() => {${code} return currentSeasons[1]; })()`, { LOADING, Date: Clock });
}

test('праздничный набор включается и выключается в полночь по Москве', () => {
  const ranges = [
    ['valentine', '2027-02-11', '2027-02-14'], ['march8', '2027-03-08', '2027-03-10'],
    ['april1', '2027-04-01', '2027-04-01'], ['birthday', '2027-07-16', '2027-07-18'],
    ['halloween', '2027-10-30', '2027-11-01'], ['easter', '2023-04-11', '2023-04-16'],
    ['easter', '2024-04-30', '2024-05-05'], ['easter', '2025-04-15', '2025-04-20'],
    ['easter', '2026-04-07', '2026-04-12'], ['easter', '2027-04-27', '2027-05-02']
  ];
  const shift = (day, minutes) => new Date(Date.parse(`${day}T00:00:00+03:00`) + minutes * 60000).toISOString();
  for (const [season, from, to] of ranges) {
    assert.equal(seasonAt(shift(from, -1)), 'regular');
    assert.equal(seasonAt(shift(from, 0)), season);
    assert.equal(seasonAt(shift(to, 24 * 60 - 1)), season);
    assert.equal(seasonAt(shift(to, 24 * 60)), 'regular');
  }
});

function clanSite(origin) {
  let listener;
  const replies = [];
  const page = {
    addEventListener(type, fn) { listener = fn; },
    postMessage(data, target) { replies.push({ data, target }); }
  };
  runInNewContext(read('clan-site.js'), {
    window: page, location: { origin }, document: { documentElement: { setAttribute() {} } },
    chrome: { runtime: { getManifest: () => manifest } }
  });
  return { replies, send: (data, source = page, from = origin) => listener({ data, source, origin: from }) };
}

test('на сайте клана расширение сообщает версию и игнорирует чужие запросы', () => {
  const origin = 'https://templars-clan.online';
  const request = { type: 'mist-clan:check-extension', slug: 'mist-overhaul', requestId: 'test' };
  const { send, replies } = clanSite(origin);
  for (const data of [null, {}, 'test', { ...request, slug: 'other' }, { ...request, requestId: 1 },
    { ...request, requestId: 'x'.repeat(65) }]) send(data);
  send(request, {});
  send(request, undefined, 'https://other.example');
  assert.equal(replies.length, 0);
  send(request);
  assert.equal(replies[0].target, origin);
  assert.equal(replies[0].data.version, manifest.version);
  assert.equal(replies[0].data.manager, 'Расширение');
});
