// ==UserScript==
// @name         Mist Overhaul
// @namespace    https://github.com/netherguy4/mist-overhaul
// @version      2026.12.30.1120
// @description  Анимированные портреты персонажей в Mist
// @author       nether
// @match        *://*.mist-game.ru/*
// @match        https://templars-clan.online/*
// @match        https://www.templars-clan.online/*
// @run-at       document-start
// @grant        none
// сам скрипт раздаёт сайт клана: raw.githubusercontent, jsDelivr и Codeberg
// открываются из РФ и Украины не у всех, а сайт открывается; к GitHub за
// свежим файлом ходит уже он.
// @updateURL    https://templars-clan.online/mist-overhaul.user.js
// @downloadURL  https://templars-clan.online/mist-overhaul.user.js
// ==/UserScript==

(() => {
  'use strict';

  // На сайте клана нужна только версия: портреты и их кеш здесь не трогаем.
  if (['https://templars-clan.online', 'https://www.templars-clan.online'].includes(location.origin)) {
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== location.origin) return;
      const request = event.data;
      if (!request || request.type !== 'mist-clan:check-extension' || request.slug !== 'mist-overhaul') return;
      if (typeof request.requestId !== 'string' || request.requestId.length > 64 || typeof GM_info === 'undefined') return;
      if (document.documentElement.hasAttribute('data-mist-overhaul-extension')) return;
      window.postMessage({
        type: 'mist-clan:extension-status',
        requestId: request.requestId,
        slug: 'mist-overhaul',
        version: GM_info.script.version,
        manager: GM_info.scriptHandler || ''
      }, location.origin);
    });
    return;
  }

  const extensionInstalled = () => document.documentElement.hasAttribute('data-mist-overhaul-extension');
  if (extensionInstalled()) {
    self.caches?.delete('mist-overhaul');
    return;
  }

  const MOVED = 'mist-extension-notice:mist-overhaul';

  function offerExtension() {
    if (extensionInstalled()) return;
    let stack = document.querySelector('#mist-extension-notices');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'mist-extension-notices';
      stack.style.cssText = 'position:fixed;right:12px;bottom:44px;z-index:10000;display:grid;gap:8px;width:300px';
      document.body.append(stack);
    }
    const card = document.createElement('section');
    card.setAttribute('aria-label', 'Mist Overhaul');
    card.style.cssText = 'padding:12px;border:2px solid #69472e;background:#f1e8c9;color:#4a2f1b;'
      + 'font:13px/1.4 Tahoma,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5)';
    card.innerHTML = `<b>Mist Overhaul теперь расширение</b>
      <p style="margin:6px 0 10px">Старый скрипт больше не обновляется. После установки он отключится сам и появятся новые экраны загрузки.</p>
      <a href="https://templars-clan.online/extensions/mist-overhaul" target="_blank" rel="noopener"
        style="display:inline-block;padding:6px 10px;background:#0f6675;color:#fff;text-decoration:none">Перейти к установке</a>
      <button type="button" style="margin-left:8px;padding:6px;border:0;background:none;color:#7a5a3c;font:inherit;text-decoration:underline;cursor:pointer">Скрыть на 3 дня</button>`;
    card.querySelector('button').addEventListener('click', () => {
      localStorage.setItem(MOVED, String(Date.now() + 3 * 24 * 60 * 60 * 1000));
      card.remove();
    });
    stack.append(card);
  }

  const supported = /Chrome\/|Firefox\//.test(navigator.userAgent);
  if (supported && window.top === window.self && Date.now() > Number(localStorage.getItem(MOVED))) {
    addEventListener('load', () => setTimeout(offerExtension, 3000));
  }

  // Портреты не через @resource: Tampermonkey держал их с первой установки и не
  // перекачивал даже после смены ссылок — в игре отдавал сборку, которой на CDN
  // давно не было. Здесь всё хранится в Cache Storage: у него, в отличие от
  // обычного кеша браузера, нет срока (jsDelivr отдаёт max-age=604800, то есть
  // неделю) и его не сносит чистка истории. Складываются все сразу, при первом
  // же заходе — см. prime() в конце файла.
  //
  // Инвалидация — в имени файла: там хеш содержимого, поэтому изменившийся
  // портрет приезжает под новым адресом, а старый вычищается из хранилища.

  // --- ссылки на портреты, дальше до конца блока правит build.py ---
  const URLS = {
    bride_amalia_milton: {"2x": "2x/bride_amalia_milton_8thmarch.fdbbe937.webm", "3x": "3x/bride_amalia_milton_8thmarch.202b834c.webm"},
    bride_amalia_milton_8thmarch: {"2x": "2x/bride_amalia_milton_8thmarch.fdbbe937.webm", "3x": "3x/bride_amalia_milton_8thmarch.202b834c.webm"},
    caravaneer: {"2x": "2x/caravaneer.8a3a4992.webm", "3x": "3x/caravaneer.6e911852.webm"},
    corvin: {"2x": "2x/corvin.c0f15317.webm", "3x": "3x/corvin.b8778f58.webm"},
    cpt_tirim_mormont: {"2x": "2x/cpt_tirim_mormont.6e0e738a.webm", "3x": "3x/cpt_tirim_mormont.5163d0da.webm"},
    demandred: {"2x": "2x/demandred.904ebbad.webm", "3x": "3x/demandred.02c5b758.webm"},
    ghost_boss_traun: {"2x": "2x/ghost_boss_traun.15b6aa95.webm", "3x": "3x/ghost_boss_traun.334721b4.webm"},
    ghost_simon_kornish: {"2x": "2x/ghost_simon_kornish.73b8088b.webm", "3x": "3x/ghost_simon_kornish.c2b4b696.webm"},
    gorkonia: {"2x": "2x/gorkonia.0c4d4fe1.webm", "3x": "3x/gorkonia.90fd7a3b.webm"},
    guild_violett_tari: {"2x": "2x/guild_violett_tari.9463d60d.webm", "3x": "3x/guild_violett_tari.d68275f1.webm"},
    ifrit: {"2x": "2x/ifrit.b581d0d6.webm", "3x": "3x/ifrit.c1e307f4.webm"},
    indiana_lester: {"2x": "2x/indiana_lester.92b95e79.webm", "3x": "3x/indiana_lester.bfe423ec.webm"},
    innkeeper: {"2x": "2x/innkeeper.5ff02954.webm", "3x": "3x/innkeeper.bcfeed9b.webm"},
    lumberjack: {"2x": "2x/lumberjack.133323bc.webm", "3x": "3x/lumberjack.afb44538.webm"},
    oracle: {"2x": "2x/oracle.c396239f.webm", "3x": "3x/oracle.96411739.webm"},
    overseas_koitira: {"2x": "2x/overseas_koitira.0e6c3453.webm", "3x": "3x/overseas_koitira.eadce047.webm"},
    poacher_vargo: {"2x": "2x/poacher_vargo.293b0b71.webm", "3x": "3x/poacher_vargo.de774094.webm"},
    postman: {"2x": "2x/postman.f85074f9.webm", "3x": "3x/postman.0ba5b680.webm"},
    prisoner_toivo_beilish: {"2x": "2x/prisoner_toivo_beilish.c6186ca1.webm", "3x": "3x/prisoner_toivo_beilish.75ae55b1.webm"},
    rogue_boss_eshtar: {"2x": "2x/rogue_boss_eshtar.11570265.webm", "3x": "3x/rogue_boss_eshtar.b06000b6.webm"},
    rogue_brun: {"2x": "2x/rogue_brun.be298cab.webm", "3x": "3x/rogue_brun.0bb338f4.webm"},
    rogue_girl_deina: {"2x": "2x/rogue_girl_deina.b8bc8f9f.webm", "3x": "3x/rogue_girl_deina.b7001e6f.webm"},
    scientist_arvin_pottery_jr: {"2x": "2x/scientist_arvin_pottery_jr.394cd7ca.webm", "3x": "3x/scientist_arvin_pottery_jr.97e6288a.webm"},
    white_mage: {"2x": "2x/white_mage.16ae480c.webm", "3x": "3x/white_mage.69c642c6.webm"},
  };
  // --- конец блока ---

  // Размер под конкретный экран. Отдавать всем 3x нельзя: на обычном мониторе
  // браузер ужимает 544x800 до 182 физических пикселей, и его фильтр
  // превращает мелкие детали в кашу. Здесь картинка почти совпадает с рамкой,
  // так что масштабирования почти нет.
  const TIER = devicePixelRatio < 2.25 ? '2x' : '3x';

  const NPC = /\/npc\/([a-z0-9_]+)\.(?:jpe?g|png)/i;
  // На поле игра использует числовые ID вместо имён из /npc/.
  const UNITS = {
    215: 'gorkonia',
    216: 'demandred',
    293: 'bride_amalia_milton',
    294: 'indiana_lester',
    295: 'rogue_brun',
    296: 'prisoner_toivo_beilish',
    297: 'rogue_girl_deina',
    298: 'ghost_simon_kornish',
  };
  const MONSTERS = {
    219: 'demandred',
    220: 'gorkonia',
    304: 'caravaneer',
    422: 'white_mage',
  };
  const PORTRAITS = '[style*="/npc/"], [style*="/units/m/"], [style*="/m/m/"]';
  const npcName = value => value.match(NPC)?.[1]
    || UNITS[value.match(/\/units\/m\/(\d+)\.(?:jpe?g|png)(?=[?"\s)]|$)/i)?.[1]]
    || MONSTERS[value.match(/\/m\/m\/(\d+)\.(?:jpe?g|png)(?=[?"\s)]|$)/i)?.[1]];
  const backgrounds = new WeakMap();
  const CACHE = 'mist-overhaul';

  // Портреты отдаёт сайт клана: jsDelivr и raw из РФ и Украины достаются не у
  // всех, а сайт открывается и сам тянет файлы с GitHub. raw остался запасным —
  // до него доходит walk(), если сайт лежит. Ключ в localStorage новый: под
  // прежним лежал номер зеркала из старого списка.
  const HOSTS = [
    'https://templars-clan.online/mist-overhaul/npc',
    'https://raw.githubusercontent.com/netherguy4/mist-overhaul/main/extension/npc',
  ];
  let host = Math.min(+localStorage.mistOverhaulMirror || 0, HOSTS.length - 1);
  let known = 'mistOverhaulMirror' in localStorage;

  // Ключ в хранилище — свой, а не адрес зеркала: иначе смена зеркала выглядела
  // бы как новый файл и всё качалось бы заново.
  const KEY = 'https://mist-overhaul.invalid/';

  let store = null;
  // хранилище открываем сразу, а не по load: подмена случается раньше, и иначе
  // портрет каждый раз шёл бы с CDN мимо уже скачанного
  const ready = self.caches ? caches.open(CACHE).then(c => (store = c), () => {})
                            : Promise.resolve();
  const blobs = new Map();              // адрес -> blob:, только для показанных
  let detachedPortrait;

  function pick(at) {
    localStorage.mistOverhaulMirror = host = at;
    known = true;
  }

  /** Скачать файл, перебирая зеркала подряд от запомненного. */
  async function walk(path) {
    for (let i = 0; i < HOSTS.length; i++) {
      const at = (host + i) % HOSTS.length;
      const res = await fetch(`${HOSTS[at]}/${path}`).catch(() => null);
      if (res?.ok) {
        pick(at);
        return res;
      }
    }
    return null;
  }

  /** Первый файл — вперегонки: спросить зеркала разом и оставить победителя.
   *
   * Заблокированный хост не отвечает отказом, а молчит до таймаута, поэтому
   * последовательный перебор задержал бы первый портрет на полминуты. Дальше
   * гонка не нужна: победитель запомнен, и остальные файлы идут прямо к нему.
   *
   * raw в гонке не участвует (потому и `-1`): он не CDN, и, выиграй он
   * случайно, скрипт остался бы на нём насовсем. Своё место запасного он не
   * теряет — до него доходит walk(). Гонка ждёт, пока ответят все, так что
   * молчащий хост вместе с протухшими остальными её подвесит; лечится это
   * само, когда зеркала обновятся.
   */
  async function race(path) {
    const racers = HOSTS.slice(0, -1);
    const stops = racers.map(() => new AbortController());
    const won = await Promise.any(racers.map((h, at) =>
      fetch(`${h}/${path}`, { signal: stops[at].signal })
        .then(res => res.ok ? [at, res] : Promise.reject(res.status)))).catch(() => null);
    if (!won) return walk(path);      // все зеркала мимо — остаётся raw
    // проигравших обрываем, иначе они докачают файл впустую
    stops.forEach((stop, at) => at !== won[0] && stop.abort());
    pick(won[0]);
    return won[1];
  }

  const grab = path => (known ? walk(path) : race(path));

  /** Адрес для показа: из хранилища, а пока его нет — прямо с зеркала. */
  async function source(path) {
    if (blobs.has(path)) return blobs.get(path);
    await ready;
    const hit = store && await store.match(KEY + path);
    if (!hit) return `${HOSTS[host]}/${path}`;
    blobs.set(path, URL.createObjectURL(await hit.blob()));
    // Адрес живёт до ухода со страницы: его ещё может использовать переносимый портрет.
    return blobs.get(path);
  }

  /** Постер анимации: первый кадр под тем же хешем, что и webm. */
  const poster = path => path.replace(/\.webm$/, '.webp');

  function createVideo({ name, src }) {
    const video = document.createElement('video');
    video.className = 'mist-overhaul';
    video.dataset.npc = name;
    Object.assign(video, { src, autoplay: true, loop: true, muted: true, playsInline: true });
    video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
                        + 'object-fit:fill;pointer-events:none';
    return video;
  }

  function showPortrait(el, state) {
    el.style.backgroundSize = '100% 100%';
    el.style.backgroundRepeat = 'no-repeat';
    el.style.backgroundImage = `${state.image}, ${state.original}`;
    state.rendered = getComputedStyle(el).backgroundImage;
    if (!state.src) return;
    state.video ??= createVideo(state);
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    if (state.video.parentElement !== el) {
      el.appendChild(state.video);
      state.video.play().catch(() => {}); // отсоединённое видео браузер мог остановить
    }
  }

  async function swapBg(el) {
    if (!el.isConnected || extensionInstalled()) return;
    const cur = getComputedStyle(el).backgroundImage;
    const name = npcName(cur);
    const previous = backgrounds.get(el);
    if (previous && cur === previous.rendered
        && (!previous.src || previous.video?.parentElement === el)) return;
    const path = URLS[name]?.[TIER];
    const reuse = previous?.name === name && previous?.image ? previous
      : name && detachedPortrait?.name === name ? detachedPortrait : null;
    const video = reuse?.video;
    if (reuse && reuse !== previous) reuse.video = null;
    if (previous) {
      backgrounds.delete(el);
      if (previous.video !== video) previous.video?.remove();
      delete el.dataset.mistOverhaul;
      el.style.backgroundSize = previous.size;
      el.style.backgroundRepeat = previous.repeat;
      el.style.position = previous.position;
    }
    if (!path) return;
    const state = {
      name, original: cur === previous?.rendered ? previous.original : cur,
      rendered: cur, size: el.style.backgroundSize,
      repeat: el.style.backgroundRepeat, position: el.style.position,
      image: reuse?.image, src: reuse?.src, video,
    };
    backgrounds.set(el, state);
    const current = () => el.isConnected && !extensionInstalled() && backgrounds.get(el) === state
      && getComputedStyle(el).backgroundImage === state.rendered;
    el.dataset.mistOverhaul = name;
    detachedPortrait = null;
    // При смене квеста готовый слой переносим в том же проходе observer, до отрисовки.
    if (state.image) {
      showPortrait(el, state);
      return;
    }
    const src = await source(path);
    if (!current()) return;

    if (!path.endsWith('.webm')) {
      // статичный портрет — обычным фоном, оригинал остаётся нижним слоем
      state.image = `url(${src})`;
      showPortrait(el, state);
      return;
    }
    // анимацию фоном не поставить, поэтому кладём <video> поверх, а под него —
    // постер с первым кадром: без него на кадр-два виден оригинал
    const still = await source(poster(path));
    if (!current()) return;
    state.image = `url(${still})`;
    state.src = src;
    showPortrait(el, state);
  }

  // <img> с портретом в игре пока не встречался, поэтому здесь только статика:
  // видео в img не вставить, а городить замену элемента ради гипотезы незачем
  async function swapImg(img) {
    const name = img.src.match(NPC)?.[1];
    if (!name || img.dataset.mistOverhaul === name) return;
    const path = URLS[name]?.[TIER];
    if (!path || path.endsWith('.webm')) return;
    img.dataset.mistOverhaul = name;
    const original = img.src;
    img.addEventListener('error', () => { img.src = original; }, { once: true });
    img.src = await source(path);
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    root.querySelectorAll(PORTRAITS).forEach(swapBg);
    root.querySelectorAll('img[src*="/npc/"]').forEach(swapImg);
  }

  // портрет меняется без перезагрузки страницы — и заменой узла, и правкой style
  new MutationObserver(records => {
    for (const r of records) {
      r.removedNodes.forEach(n => {
        const v = n.nodeType === 1 && (n.matches('video.mist-overhaul')
          ? n : n.querySelector('video.mist-overhaul'));
        if (!v || v.isConnected) return;
        const state = backgrounds.get(v.parentElement) || backgrounds.get(r.target);
        if (state?.video === v) detachedPortrait = state;
      });
    }
    for (const r of records) {
      if (r.type === 'attributes') {
        if (r.target.tagName === 'IMG') swapImg(r.target);
        else if (r.target.matches(PORTRAITS) || backgrounds.has(r.target)) swapBg(r.target);
      } else {
        r.addedNodes.forEach(n => {
          scan(n);
          if (n.nodeType === 1 && n.matches(PORTRAITS)) swapBg(n);
        });
        if (backgrounds.has(r.target)) swapBg(r.target);
      }
    }
  }).observe(document.documentElement, {
    childList: true, subtree: true, attributeFilter: ['style', 'src'],
  });

  scan(document);
  document.addEventListener('DOMContentLoaded', () => scan(document));

  /** Сложить все портреты в хранилище и выкинуть оставшиеся от прошлых версий. */
  async function prime() {
    await ready;
    if (!store) return;               // не защищённый контекст — работаем прямо с зеркала
    const want = new Set(Object.values(URLS).flatMap(v =>
      v[TIER].endsWith('.webm') ? [v[TIER], poster(v[TIER])] : [v[TIER]]));
    for (const req of await store.keys()) {
      if (!want.has(req.url.slice(KEY.length))) await store.delete(req);   // имя сменилось = старый файл
    }
    for (const path of want) {
      if (await store.match(KEY + path)) continue;
      const res = await grab(path);
      if (res) await store.put(KEY + path, res).catch(() => {});
    }
  }

  // Тянем всё сразу, не дожидаясь встречи с персонажем, но после load —
  // чтобы не отбирать канал у самой игры. Ждём его не дольше пяти секунд:
  // молчащее зеркало держит незагруженным портрет, который уже на странице, а
  // с ним и сам load — и предзагрузка не начиналась бы вовсе.
  let started;
  const start = () => (started ||= prime());
  addEventListener('load', start);
  setTimeout(start, 5000);
})();
