# Mist Overhaul: карточка в магазинах

## Общее

**Название:** Mist Overhaul

**Кратко:** Анимированные портреты персонажей и экраны загрузки в игре Mist

**Описание:**

> Меняет оформление браузерной игры Mist (mist-game.ru).
>
> Портреты
> • Анимированные портреты всех 23 персонажей в высоком разрешении.
> • Работают в диалогах, списках и у части персонажей в бою.
>
> Экраны загрузки
> • Наборы для обычных дней и праздников: Новый год, 14 февраля, 8 марта, 1 апреля, Пасха, день рождения игры, Хэллоуин.
> • Праздничные включаются и выключаются сами по датам.
> • Экран можно показывать случайно, закрепить один или вернуть экран игры: кнопка с картинкой в левом нижнем углу игры.
>
> Откровенные экраны
> В расширении есть экраны с персонажами в откровенных нарядах, без наготы. Они скрыты и не появятся, пока вы не включите их в окне выбора экрана.
>
> Картинки и видео лежат внутри расширения, поэтому оно занимает 64 МБ. Данные не собираются.
>
> Неофициальное расширение от игроков. С администрацией Mist не связано.

**Скриншоты:** `1-new-year.png`, `2-regular.png`, `3-portraits.png`, `4-picker.png`

**Сайт:** https://templars-clan.online/extensions/mist-overhaul

## Chrome

- Архив: `dist/mist-overhaul-chrome.zip`
- Язык: русский. Категория: «Игры»
- Значок: `extension/icons/128.png`. Маленькая плитка: `tile-440x280.png`
- Контент для взрослых (Mature content): **да**
- Политика конфиденциальности: https://github.com/netherguy4/mist-overhaul/blob/main/PRIVACY.md
- Удалённый код: **нет**
- Сбор данных: ничего не отмечать, три подтверждения внизу отметить
- Оплата: бесплатно. Видимость: общедоступно. Регионы: все

**Единственное назначение:**

> Changes the look of the browser game Mist (mist-game.ru): animated character portraits and custom loading screens.

**declarativeNetRequest:**

> Redirects the original portrait images on i.mist-game.ru/npc/ to images bundled with the extension, so the original does not flash before the animation starts. The rules are static and match only those images.

**Доступ к сайтам:**

> mist-game.ru: content scripts show the bundled portraits, loading screens and the screen picker on the game pages, and static rules redirect portrait images. templars-clan.online: the content script only answers the clan site with the installed extension version, so its install pages can show "Installed". It runs on the whole site because navigation between pages does not reload the document. It reads nothing and sends nothing elsewhere.

## Firefox

- Архив: `dist/mist-overhaul-firefox.zip`
- Распространение: на этом сайте (On this site)
- Платформа: только Firefox для компьютера
- Генераторы и сборщики кода: да, приложить архив исходников (`git archive --format=zip -o source.zip HEAD -- . ':!Loading screens' ':!Mist characters' ':!store'`). Скрипт сборки создаёт часть файлов
- Адрес (slug): `mist-overhaul`
- Категория: Games & Entertainment
- Лицензия: All Rights Reserved
- Политика конфиденциальности: не нужна, данные не собираются

## Заметки рецензенту (Chrome: инструкции для проверки, Firefox: Notes to Reviewer)

> Unofficial fan extension for the browser game Mist (mist-game.ru), not affiliated with its developers. It changes the look of the game: animated character portraits and custom loading screens. All media is bundled, nothing is downloaded, no data is collected.
>
> The code is not minified or bundled. assets.js (a table of bundled media files) and rules.json are readable and written by build.py. Repository: https://github.com/netherguy4/mist-overhaul
>
> How to test without an account: open https://www.mist-game.ru/. A custom loading screen replaces the original one. Portraits appear in the game after signing in.
>
> mist-game.ru does not send its intermediate certificate, so a new Firefox profile may show SEC_ERROR_UNKNOWN_ISSUER. This is a server issue unrelated to the extension.
>
> Some optional loading screens show characters in revealing outfits. They are hidden and never appear unless the user turns them on. There is no nudity.
>
> On templars-clan.online the extension only answers the site with its version number.
