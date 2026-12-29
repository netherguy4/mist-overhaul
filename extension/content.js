((startMistOverhaul) => {
  const storeCopy = 'mistOverhaulStoreCopy';
  const fromStore = 'update_url' in chrome.runtime.getManifest();
  if (fromStore) localStorage.setItem(storeCopy, '');
  if (fromStore || localStorage.getItem(storeCopy) === null) startMistOverhaul();
  else document.addEventListener('DOMContentLoaded', () => {
    if ('mistOverhaulExtension' in document.documentElement.dataset) return;
    localStorage.removeItem(storeCopy);
    startMistOverhaul();
  });
})(() => {
  'use strict';

  if ('mistOverhaulExtension' in document.documentElement.dataset) return;
  document.documentElement.dataset.mistOverhaulExtension = '';

  const fileUrl = path => chrome.runtime.getURL(`npc/${path}`);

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
  let detachedPortrait;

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

  function takeDetachedVideo(name) {
    if (!name || detachedPortrait?.name !== name) return null;
    const { video } = detachedPortrait;
    detachedPortrait.video = null;
    return video;
  }

  const isShown = (el, state, background) => background.includes(state.layer)
    && (!state.src || state.video?.parentElement === el);

  function showPortrait(el, state) {
    el.style.backgroundSize = '100% 100%';
    el.style.backgroundRepeat = 'no-repeat';
    el.style.backgroundImage = `${state.image}, ${state.original}`;
    if (!state.src) return;
    state.video ??= createVideo(state);
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    if (state.video.parentElement !== el) {
      el.appendChild(state.video);
      state.video.play().catch(() => {}); // отсоединённое видео браузер мог остановить
    }
  }

  function swapBg(el) {
    if (!el.isConnected) return;
    const cur = getComputedStyle(el).backgroundImage;
    const name = npcName(cur);
    const previous = backgrounds.get(el);
    const sameNpc = Boolean(previous) && previous.name === name;
    if (sameNpc && isShown(el, previous, cur)) return;
    const path = PORTRAIT_FILES[name]?.[TIER];
    const video = sameNpc ? previous.video : takeDetachedVideo(name);
    if (previous) {
      backgrounds.delete(el);
      if (previous.video !== video) previous.video?.remove();
      delete el.dataset.mistOverhaul;
      el.style.backgroundSize = previous.size;
      el.style.backgroundRepeat = previous.repeat;
      el.style.position = previous.position;
    }
    if (!path) return;
    const layer = fileUrl(poster(path));
    const state = {
      name, layer, image: `url(${layer})`,
      original: previous && cur.includes(previous.layer) ? previous.original : cur,
      size: el.style.backgroundSize, repeat: el.style.backgroundRepeat, position: el.style.position,
      src: path.endsWith('.webm') ? fileUrl(path) : null, video,
    };
    backgrounds.set(el, state);
    el.dataset.mistOverhaul = name;
    detachedPortrait = null;
    showPortrait(el, state);
  }

  // <img> с портретом в игре пока не встречался, поэтому здесь только статика:
  // видео в img не вставить, а городить замену элемента ради гипотезы незачем
  function swapImg(img) {
    const name = img.src.match(NPC)?.[1];
    if (!name || img.dataset.mistOverhaul === name) return;
    const path = PORTRAIT_FILES[name]?.[TIER];
    if (!path || path.endsWith('.webm')) return;
    img.dataset.mistOverhaul = name;
    const original = img.src;
    img.addEventListener('error', () => { img.src = original; }, { once: true });
    img.src = fileUrl(path);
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

  let activeSeason = null;

  const DAY = 24 * 60 * 60 * 1000;

  /** Православная Пасха по григорианскому календарю; верно до 2099 года. */
  function orthodoxEaster(year) {
    const moon = (19 * (year % 19) + 15) % 30;
    const weekday = (2 * (year % 4) + 4 * (year % 7) - moon + 34) % 7;
    return Date.UTC(year, 2, 22 + moon + weekday + 13);
  }

  /** Праздник сегодня, по серверному (московскому) времени. */
  function holiday() {
    const now = new Date(Date.now() + DAY / 8);
    const day = now.toISOString().slice(5, 10);
    const beforeEaster = (orthodoxEaster(now.getUTCFullYear()) - now.setUTCHours(0, 0, 0, 0)) / DAY;
    return Object.keys(LOADING.seasons).find(season => {
      const { from, to, easter } = LOADING.seasons[season];
      return easter ? beforeEaster >= 0 && beforeEaster <= 5 : from <= day && day <= to;
    });
  }

  const currentSeasons = ['new_year', holiday() ?? 'regular'];

  function onDomReady(action) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', action);
    else action();
  }

  const choiceKey = season => `mistOverhaulLoading.${season}`;

  function loadingChoice(season) {
    const { screens } = LOADING.seasons[season];
    const inherited = season === holiday() && localStorage.getItem(choiceKey('regular')) === 'original'
      ? 'original' : null;
    const saved = localStorage.getItem(choiceKey(season)) ?? inherited;
    return saved === 'original' || Object.hasOwn(screens, saved) ? saved : 'random';
  }

  const RANDOM_MODES = {
    safe: { title: 'Без откровенных', accepts: ({ explicit }) => !explicit },
    all: { title: 'Все', accepts: () => true },
    explicit: { title: 'Только откровенные', accepts: ({ explicit }) => explicit },
  };

  function randomMode() {
    const saved = localStorage.mistOverhaulLoadingRandom;
    return Object.hasOwn(RANDOM_MODES, saved) ? saved : 'safe';
  }

  function loadingCandidates(season, choice) {
    const { screens } = LOADING.seasons[season];
    if (choice === 'original') return [];
    if (choice !== 'random') return [screens[choice]];
    return Object.values(screens).filter(RANDOM_MODES[randomMode()].accepts);
  }

  function loadingCss(selector, { anchor, aspect }, art, logo) {
    const height = `min(700px, 98vw / ${aspect}, (50vh + 15px) / ${anchor})`;
    return `html ${selector} {
      background: url("${logo}") 50% calc(50vh + 19px) / 150px auto no-repeat,
        radial-gradient(closest-side, rgba(0, 0, 0, .8) 45%, transparent) 50% calc(50vh - 15px) / 400px 190px no-repeat,
        url("${art}") 50% calc(50vh + 15px - ${anchor} * ${height}) / auto calc(${height}) no-repeat #000;
    }`;
  }

  const lastKey = season => `mistOverhaulLoadingLast.${season}`;

  function pickScreen(screens, season) {
    const fresh = screens.filter(({ path }) => path !== localStorage.getItem(lastKey(season)));
    const pool = fresh.length ? fresh : screens;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function rememberShown(season, { path }) {
    onDomReady(() => activeSeason === season && localStorage.setItem(lastKey(season), path));
  }

  const nextFrame = () => new Promise(resolve => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, 150);
  });

  /** Дать экрану отрисоваться до запуска игры: её обработчик DOMContentLoaded
   * занимает страницу на несколько секунд, и всё это время кадры не меняются. */
  function paintBeforeGame(selector, art) {
    if (document.readyState !== 'loading') return;
    const image = new Image();
    image.src = art;
    const decoded = Promise.race([image.decode().catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 150))]);
    window.addEventListener('DOMContentLoaded', event => {
      if (!document.querySelector(selector)) return;
      event.stopImmediatePropagation();
      decoded.then(nextFrame).then(() => document.dispatchEvent(
        new Event('DOMContentLoaded', { bubbles: true })));
    }, { capture: true, once: true });
  }

  function showLoading(season) {
    const screens = loadingCandidates(season, loadingChoice(season));
    if (!screens.length) return;
    const screen = pickScreen(screens, season);
    const { selector } = LOADING.seasons[season];
    const art = fileUrl(screen.path);
    const style = document.createElement('style');
    style.textContent = loadingCss(selector, screen, art, fileUrl(LOADING.logo));
    document.documentElement.append(style);
    paintBeforeGame(selector, art);
    rememberShown(season, screen);
  }

  const PICKER_CSS = `
    #leftbtns.mo-wide { width: 159px; }
    #mo-loading-button { box-sizing: border-box; width: 27px; height: 22px; margin: 4px 0 0 -1px;
      padding: 1px 2px 2px 0; border: 0; border-radius: 0; color: #fff;
      --edge: #268fa7; --face: #18748c 3px, #0e5b6f 3px 4px, #0d5669 4px 5px, #598e9d 5px 6px,
        #276a7c 6px 14px, #268fa7 14px 16px, #48a6bf 16px;
      background: linear-gradient(#aa9c87 1px, #001622 1px 2px, transparent 2px 19px,
          #0e0d0b 19px 20px, #c0beb9 20px 21px, #07313f 21px),
        linear-gradient(90deg, #232422 1px, var(--edge) 1px 2px, transparent 2px 23px,
          var(--edge) 23px 24px, #232422 24px 25px, #c0beb9 25px 26px, #07313f 26px),
        linear-gradient(var(--face)); }
    #mo-loading-button[aria-expanded="true"] { color: #cf8c49; --edge: #a66f38;
      --face: #67340f 3px, #501c09 3px 5px, #7b542a 5px 6px, #67340f 6px 14px,
        #8a5523 14px 16px, #af864f 16px; }
    #mo-loading-button svg { display: block; margin: auto; filter: drop-shadow(0 0 1px #000); }
    #mo-loading-picker { position: fixed; left: 8px; bottom: 38px; z-index: 10000;
      box-sizing: border-box; width: 456px; max-width: calc(100vw - 16px);
      max-height: calc(100vh - 46px); overflow: auto; padding: 10px; border: 2px solid #69472e;
      background: #f1e8c9; color: #4a2f1b; font: 12px/1.3 Tahoma, sans-serif;
      box-shadow: 0 4px 16px rgba(0, 0, 0, .5); }
    #mo-loading-picker header { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
    #mo-loading-picker h2 { margin: 0; font: bold 14px/1.3 Tahoma, sans-serif; color: inherit; }
    #mo-loading-picker h3 { margin: 12px 0 6px; font: bold 12px/1.3 Tahoma, sans-serif; color: inherit; }
    #mo-loading-options button { min-width: 0; padding: 4px; border: 2px solid transparent;
      background: none; color: inherit; font: inherit; text-align: center; cursor: pointer; }
    #mo-loading-options button:hover { background: #e0d2a8; }
    #mo-loading-options button[aria-checked="true"] { border-color: #0f6675; background: #e0d2a8; }
    #mo-loading-picker button:focus-visible, #mo-loading-button:focus-visible {
      outline: 2px solid #0f6675; outline-offset: 1px; }
    #mo-loading-random { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #c4ad7c; }
    #mo-loading-random button { padding: 6px 4px; }
    #mo-loading-random button + button { border-left: 1px solid #c4ad7c; }
    #mo-loading-random button[aria-checked="true"] { border-color: #0f6675; background: #0f6675; color: #fff; }
    .mo-loading-grid { display: grid; grid-template-columns: repeat(var(--columns), 1fr); gap: 6px; }
    .mo-loading-grid[hidden] { display: none; }
    #mo-loading-explicit { margin-top: 6px; }
    .mo-loading-grid button { display: flex; flex-direction: column; align-items: center; }
    .mo-loading-grid i { display: block; width: 100%; aspect-ratio: 4 / 3; margin-bottom: 4px;
      background: #000 center / contain no-repeat; }
    #mo-loading-options footer { display: flex; justify-content: space-between; margin-top: 8px; }
    #mo-loading-options footer button { padding: 2px 4px; border-width: 1px; color: #7a5a3c; font-size: 11px; }
    #mo-loading-options footer button:not([aria-checked="true"]) { text-decoration: underline; }
    #mo-loading-status { flex: 1; text-align: right; }
    #mo-loading-close { width: 24px; height: 24px; padding: 0; border: 0; background: none;
      color: inherit; font: 20px/1 sans-serif; cursor: pointer; }
  `;

  function openPicker(button, season) {
    const { screens, title: seasonTitle } = LOADING.seasons[season];
    const picker = document.createElement('div');
    picker.id = 'mo-loading-picker';
    picker.setAttribute('role', 'dialog');
    picker.setAttribute('aria-labelledby', 'mo-loading-title');
    picker.innerHTML = `<header><h2 id="mo-loading-title">Экран загрузки</h2>
      <span id="mo-loading-status" role="status"></span>
      <button id="mo-loading-close" type="button" title="Закрыть" aria-label="Закрыть">×</button></header>
      <div id="mo-loading-options" role="radiogroup" aria-labelledby="mo-loading-title">
        <h3>Случайный при каждом входе</h3>
        <div id="mo-loading-random"></div>
        <h3>Всегда один</h3>
        <div class="mo-loading-grid"></div>
        <div class="mo-loading-grid" id="mo-loading-explicit" hidden></div>
        <footer><button id="mo-loading-reveal" type="button" aria-controls="mo-loading-explicit"></button></footer>
      </div>`;
    if (seasonTitle) picker.querySelector('h2').textContent += `: ${seasonTitle}`;
    const options = picker.querySelector('#mo-loading-options');
    const status = picker.querySelector('#mo-loading-status');
    const reveal = picker.querySelector('#mo-loading-reveal');
    const [safeGrid, explicitGrid] = picker.querySelectorAll('.mo-loading-grid');
    const groups = Object.groupBy(Object.entries(screens),
      ([, { explicit }]) => explicit ? 'explicit' : 'safe');

    function markSelected() {
      const choice = loadingChoice(season);
      for (const option of options.querySelectorAll('[role="radio"]')) {
        const { choice: value, mode } = option.dataset;
        option.setAttribute('aria-checked',
          String(value === choice && (!mode || mode === randomMode())));
      }
    }

    function choose({ choice, mode }) {
      localStorage.setItem(choiceKey(season), choice);
      if (mode) localStorage.mistOverhaulLoadingRandom = mode;
      markSelected();
      status.textContent = 'Появится при следующем входе в игру.';
    }

    function addOption(parent, title, data) {
      const option = document.createElement('button');
      option.type = 'button';
      option.setAttribute('role', 'radio');
      Object.assign(option.dataset, data);
      option.append(title);
      option.addEventListener('click', () => choose(data));
      parent.append(option);
      return option;
    }

    function addScreens(grid, entries) {
      for (const [name, { title, thumb }] of entries) {
        const preview = document.createElement('i');
        preview.style.backgroundImage = `url("${fileUrl(thumb)}")`;
        addOption(grid, title, { choice: name }).prepend(preview);
      }
    }

    function showExplicit(shown) {
      if (shown && !explicitGrid.children.length) addScreens(explicitGrid, groups.explicit);
      explicitGrid.hidden = !shown;
      reveal.textContent = shown ? 'Скрыть откровенные' : `Показать откровенные (${groups.explicit.length})`;
      reveal.setAttribute('aria-expanded', String(shown));
      markSelected();
    }

    for (const [mode, { title }] of Object.entries(RANDOM_MODES)) {
      addOption(picker.querySelector('#mo-loading-random'), title, { choice: 'random', mode });
    }
    picker.style.setProperty('--columns', groups.safe.length % 3 ? 4 : 3);
    addScreens(safeGrid, groups.safe);
    addOption(picker.querySelector('footer'), 'Оставить экран игры', { choice: 'original' });
    reveal.addEventListener('click', () => showExplicit(explicitGrid.hidden));
    showExplicit(Boolean(screens[loadingChoice(season)]?.explicit));

    const controller = new AbortController();
    const { signal } = controller;
    const close = () => {
      controller.abort();
      picker.remove();
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    };
    picker.querySelector('#mo-loading-close').addEventListener('click', close);
    document.addEventListener('keydown', event => event.key === 'Escape' && close(), { signal });
    document.addEventListener('pointerdown', event => {
      if (!picker.contains(event.target) && !button.contains(event.target)) close();
    }, { signal });
    button.setAttribute('aria-expanded', 'true');
    document.body.append(picker);
    options.querySelector('[aria-checked="true"]').focus();
    return close;
  }

  function addPickerButton(season) {
    const panel = document.querySelector('#leftbtns');
    if (!panel || panel.querySelector('#mo-loading-button')) return;
    const style = document.createElement('style');
    style.textContent = PICKER_CSS;
    document.documentElement.append(style);
    const button = document.createElement('button');
    button.id = 'mo-loading-button';
    button.type = 'button';
    button.className = 'cbtn';
    button.title = 'Экран загрузки';
    button.innerHTML = `<svg viewBox="0 0 15 11" width="15" height="11" shape-rendering="crispEdges" aria-hidden="true">
      <path fill="currentColor" fill-rule="evenodd" d="M0 0h15v11H0zM1 1v9h13V1zM2 9l4-5 3 3 1-1 3 3zM10 2h2v2h-2z"/></svg>`;
    button.setAttribute('aria-label', 'Экран загрузки');
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    let close;
    button.addEventListener('click', () => {
      if (document.querySelector('#mo-loading-picker')) close();
      else close = openPicker(button, season);
    });
    panel.classList.add('mo-wide');
    panel.append(button);
  }

  function detectSeason() {
    activeSeason = currentSeasons
      .find(season => document.querySelector(LOADING.seasons[season].selector)) ?? null;
    if (activeSeason) addPickerButton(activeSeason);
  }

  onDomReady(detectSeason);
  currentSeasons.forEach(showLoading);
});
