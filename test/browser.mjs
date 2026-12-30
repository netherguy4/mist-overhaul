import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.env.CHROME;
if (!chromePath) throw new Error('Укажите путь к Chrome for Testing или Chromium: CHROME=/путь node test/browser.mjs');

const here = path => fileURLToPath(new URL(path, import.meta.url));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), 'mist-overhaul-'));
const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', `--user-data-dir=${profile}`,
  '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--window-size=1366,768', 'about:blank'],
{ stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const [, , , input, output] = chrome.stdio;
const waiting = new Map();
const errors = [];
let failures = 0;
let lastId = 0;

function send(method, params = {}, sessionId) {
  const id = ++lastId;
  input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
}

function receive({ id, error, result, method, params, sessionId }) {
  if (id) {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  } else if (method === 'Runtime.exceptionThrown') {
    errors.push(params.exceptionDetails.exception?.description);
  } else if (method === 'Fetch.requestPaused') {
    const page = new URL(params.request.url).pathname === '/portraits' ? 'fixture.html' : 'loading.html';
    send('Fetch.fulfillRequest', {
      requestId: params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
      body: readFileSync(here(page)).toString('base64')
    }, sessionId);
  }
}

let buffer = '';
output.setEncoding('utf8').on('data', chunk => {
  const messages = (buffer + chunk).split('\0');
  buffer = messages.pop();
  messages.map(message => JSON.parse(message)).forEach(receive);
});

function check(title, passed) {
  console.log(passed ? 'PASS' : 'FAIL', title);
  if (!passed) failures++;
}

async function openTab() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.mist-game.ru/*' }] }, sessionId);
  async function run(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  }
  async function go(path) {
    await send('Page.navigate', { url: `https://www.mist-game.ru/${path}` }, sessionId);
    for (let i = 0; i < 100; i++) {
      if (await run(`!!document.querySelector('#mo-loading-button, #out')`).catch(() => false)) return;
      await sleep(50);
    }
    throw new Error(`страница «${path}» не загрузилась`);
  }
  return { go, run };
}

async function checkPortraits() {
  const tab = await openTab();
  await tab.go('portraits');
  for (let i = 0; i < 80 && !await tab.run(`'done' in out.dataset`); i++) await sleep(500);
  const lines = (await tab.run('out.textContent')).split('\n');
  for (const line of lines) check(`портреты: ${line.slice(5)}`, line.startsWith('PASS'));
  check('портреты: проверка дошла до конца', await tab.run(`'done' in out.dataset`));
}

async function checkLoading() {
  const tab = await openTab();
  const shown = () => tab.run(`getComputedStyle(preloader).backgroundImage.match(/loading\\/(\\w+)\\./g)?.at(-1).slice(8, -1)`);
  const click = selector => tab.run(`document.querySelector('${selector}').click()`);
  for (const path of ['', '?regular']) {
    await tab.go(path);
    await click('#mo-loading-button');
    const names = async grid => (await tab.run(`[...document.querySelectorAll('${grid} [data-choice]')].map(b => b.dataset.choice).join()`)).split(',');
    await click('#mo-loading-reveal');
    const explicit = await names('#mo-loading-explicit');
    const safe = (await names('.mo-loading-grid')).filter(name => !explicit.includes(name));
    const kind = path ? 'обычный набор' : 'новогодний набор';
    check(`${kind}: ${safe.length} обычных, ${explicit.length} откровенных`, safe.length === 8 && explicit.length === (path ? 9 : 6));
    const modes = [['safe', safe], ['explicit', explicit], ['all', [...safe, ...explicit]]];
    for (const [mode, allowed] of modes) {
      if (!await tab.run(`!!document.querySelector('#mo-loading-picker')`)) await click('#mo-loading-button');
      await click(`[data-mode=${mode}]`);
      const seen = [];
      for (let i = 0; i < 5; i++) {
        await tab.go(path);
        seen.push(await shown());
      }
      check(`${kind}, режим ${mode}: только подходящие и без повтора подряд`,
        seen.every((name, i) => allowed.includes(name) && name !== seen[i - 1]));
    }
    await click('#mo-loading-button');
    await click(`[data-choice=${safe[0]}]`);
    await tab.go(path);
    check(`${kind}: закреплённый экран показан`, await shown() === safe[0]);
    await click('#mo-loading-button');
    await click('[data-choice=original]');
    await tab.go(path);
    check(`${kind}: экран игры оставлен`, await shown() === undefined);
  }
}

const deadline = setTimeout(() => {
  console.log('FAIL проверка не уложилась в минуту');
  chrome.kill();
  process.exit(1);
}, 60000);

try {
  await send('Extensions.loadUnpacked', { path: here('../extension') });
  await Promise.all([checkPortraits(), checkLoading()]);
  check(`ошибок на странице нет ${errors.join('; ')}`, !errors.length);
} finally {
  clearTimeout(deadline);
  chrome.kill();
  await new Promise(resolve => chrome.once('exit', resolve));
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failures ? 1 : 0);
