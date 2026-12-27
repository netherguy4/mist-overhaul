#!/usr/bin/env python3
"""Видео NPC -> бесшовно зациклённая анимация VP9 + расширение.

Генератор отдаёт 9:16 двумя способами. Если портрет целиком, а сверху и снизу
чёрные поля, они срезаются — получается кадрирование оригинала. Если это
центральный кроп, кадры вкладываются обратно в апскейл с растушёвкой по бокам;
такой вариант хуже: генератор перерисовывает детали, и середина заметно
расходится с нетронутыми краями.
"""
import hashlib
import json
import re
import subprocess
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).parent
SRC = ROOT / "Mist characters"
EXTENSION = ROOT / "extension"
EXT_NPC = EXTENSION / "npc"
DIST = ROOT / "dist"

FIREFOX = {
    "browser_specific_settings": {
        "gecko": {
            "id": "mist-overhaul@templars-clan.online",
            "strict_min_version": "142.0",
            "data_collection_permissions": {"required": ["none"]},
        },
    },
}

# Игровая рамка портрета — 181x267 CSS-пикселей. Отдаём три размера и выбираем
# по devicePixelRatio: на обычном экране 3x пришлось бы ужимать втрое, и фильтр
# браузера превращал мелкие детали в кашу. Каждый клиент качает только свой.
TIERS = {"2x": 534, "3x": 800}
FPS = 24
MIN_LOOP = 72        # кадров, минимум 3 с — короче петля читается как дёрганье
BRIDGE = 3           # синтезированных кадров, которыми закрывается стык петли
BAR = 10             # яркость, ниже которой строка кадра считается чёрным полем

# Игровое имя -> имя ассета. Один портрет приходит под несколькими адресами:
# у Амалии обычный /npc/bride_amalia_milton.jpg и праздничный _8thmarch, а
# отдельного видео у обычной нет — оба адреса ведут на праздничную анимацию.
ALIASES = {"bride_amalia_milton": "bride_amalia_milton_8thmarch"}


LOADING_SRC = ROOT / "Loading screens"
REGULAR_SCREEN = '#preloader:not([class*="pbg_"])'
LOADING_SEASONS = {
    "new_year": {
        "selector": "#preloader.pbg_new_year",
        "screens": {
            "guardians": {"title": "Дед Мороз и Снегурочка", "anchor": 0.55, "fade": False},
            "counter": {"title": "Новогодний прилавок", "anchor": 0.77, "fade": False},
            "months": {"title": "Зимние месяцы", "anchor": 0.82, "fade": False},
            "carnival": {"title": "Карнавальный бой", "anchor": 0.76, "fade": False},
            "baubles": {"title": "Снежки у ёлки", "anchor": 0.78, "fade": False},
            "revellers": {"title": "Гуляка на арене", "anchor": 0.82, "fade": False},
            "ice_hall": {"title": "Ледяной чертог", "anchor": 0.65, "fade": True},
            "town": {"title": "Кот на подоконнике", "anchor": 0.72, "fade": False},
            "snow_market": {"title": "Снегурочка на площади", "anchor": 0.82, "fade": False,
                            "explicit": True},
            "snow_hall": {"title": "Снегурочка на карнавале", "anchor": 0.84, "fade": False,
                          "explicit": True},
            "snow_gate": {"title": "Огни Белонга", "anchor": 0.82, "fade": False, "explicit": True},
        },
    },
    "regular": {
        "selector": REGULAR_SCREEN,
        "screens": {
            "trio": {"title": "Троица", "anchor": 0.6, "fade": False},
            "belong": {"title": "Новый Белонг", "anchor": 0.76, "fade": False},
            "arena": {"title": "Призыв Тени", "anchor": 0.78, "fade": False},
            "war": {"title": "Война Гордыни", "anchor": 0.74, "fade": False},
            "tunnel": {"title": "Забытый тоннель", "anchor": 0.81, "fade": False},
            "caravan": {"title": "Караван", "anchor": 0.82, "fade": False},
            "inn": {"title": "Таверна Белонга", "anchor": 0.81, "fade": False},
            "ark": {"title": "Ковчег Созидания", "anchor": 0.8, "fade": False},
            "mist_scout": {"title": "Разведчица Ордена Тумана", "anchor": 0.82, "fade": False,
                           "explicit": True},
            "phoenix_warrior": {"title": "Воительница Феникса", "anchor": 0.82, "fade": False,
                                "explicit": True},
            "ziyat_corsair": {"title": "Корсарка Зията", "anchor": 0.84, "fade": False,
                              "explicit": True},
        },
    },
    "halloween": {
        "selector": REGULAR_SCREEN,
        "title": "Хэллоуин",
        "from": "10-30",
        "to": "11-01",
        "screens": {
            "halloween_trio": {"title": "Проклятая Троица", "anchor": 0.8, "fade": "top"},
            "halloween_bell": {"title": "Полночь в Белонге", "anchor": 0.8, "fade": False},
            "halloween_shadows": {"title": "Восстание Теней", "anchor": 0.8, "fade": False},
            "halloween_tunnel": {"title": "Проклятие кристалла", "anchor": 0.8, "fade": False},
            "halloween_inn": {"title": "Пир призраков", "anchor": 0.82, "fade": False},
            "halloween_caravan": {"title": "Призрачный караван", "anchor": 0.8, "fade": False},
            "halloween_witch": {"title": "Ведьма Ордена Тумана", "anchor": 0.8, "fade": False, "explicit": True},
            "halloween_vampire": {"title": "Вампирша Зията", "anchor": 0.8, "fade": "top", "explicit": True},
            "halloween_demon": {"title": "Демонесса Феникса", "anchor": 0.8, "fade": False, "explicit": True},
        },
    },
    "birthday": {
        "selector": REGULAR_SCREEN,
        "title": "День рождения Mist",
        "from": "07-16",
        "to": "07-18",
        "screens": {
            "birthday_trio": {"title": "Праздничная Троица", "anchor": 0.8, "fade": False},
            "birthday_bell": {"title": "Первый звон", "anchor": 0.8, "fade": False},
            "birthday_peace": {"title": "Союз четырёх городов", "anchor": 0.8, "fade": False},
            "birthday_champion": {"title": "Чемпион Белонга", "anchor": 0.8, "fade": False},
            "birthday_feast": {"title": "Именинный торт", "anchor": 0.8, "fade": False},
            "birthday_salute": {"title": "Возрождение Феникса", "anchor": 0.8, "fade": False},
            "birthday_mist": {"title": "Маскарад Ордена Тумана", "anchor": 0.8, "fade": False, "explicit": True},
            "birthday_ziyat": {"title": "Праздничная регата Зията", "anchor": 0.84, "fade": "top", "explicit": True},
            "birthday_phoenix": {"title": "Огненный танец Феникса", "anchor": 0.83, "fade": False, "explicit": True},
        },
    },
    "valentine": {
        "selector": REGULAR_SCREEN,
        "title": "День влюблённых",
        "from": "02-11",
        "to": "02-14",
        "screens": {
            "valentine_guardians": {"title": "Стражи клятвы", "anchor": 0.82, "fade": False},
            "valentine_walls": {"title": "Свидание в Белонге", "anchor": 0.8, "fade": False},
            "valentine_ball": {"title": "Бал влюблённых", "anchor": 0.8, "fade": False},
            "valentine_rings": {"title": "Два кольца", "anchor": 0.8, "fade": False},
            "valentine_archer": {"title": "Стрела любви", "anchor": 0.82, "fade": "top", "explicit": True},
            "valentine_love": {"title": "Богиня любви", "anchor": 0.8, "fade": False, "explicit": True},
            "valentine_ziyat": {"title": "Письмо из Зията", "anchor": 0.8, "fade": False, "explicit": True},
        },
    },
    "march8": {
        "selector": REGULAR_SCREEN,
        "title": "8 Марта",
        "from": "03-08",
        "to": "03-10",
        "screens": {
            "march8_sisters": {"title": "Защитницы Белонга", "anchor": 0.82, "fade": False},
            "march8_market": {"title": "Весенний рынок", "anchor": 0.8, "fade": False},
            "march8_amalia": {"title": "Пробуждение весны", "anchor": 0.8, "fade": False},
            "march8_artisan": {"title": "Ирис Созидания", "anchor": 0.8, "fade": False},
            "march8_mist": {"title": "Подарок ворона", "anchor": 0.8, "fade": False, "explicit": True},
            "march8_phoenix": {"title": "Огненные маки", "anchor": 0.8, "fade": False, "explicit": True},
            "march8_ziyat": {"title": "Мимоза Зията", "anchor": 0.8, "fade": False, "explicit": True},
        },
    },
    "april1": {
        "selector": REGULAR_SCREEN,
        "title": "1 апреля",
        "from": "04-01",
        "to": "04-01",
        "screens": {
            "april1_summon": {"title": "Ошибка призыва", "anchor": 0.8, "fade": False},
            "april1_ladle": {"title": "Не та Тень", "anchor": 0.8, "fade": False},
            "april1_duel": {"title": "Битва титанов", "anchor": 0.8, "fade": False},
            "april1_ziyat": {"title": "Непотопляемая армада", "anchor": 0.88, "fade": False, "explicit": True},
            "april1_phoenix": {"title": "Феникс средней прожарки", "anchor": 0.8, "fade": False, "explicit": True},
            "april1_mist": {"title": "Парные сковороды +12", "anchor": 0.8, "fade": False, "explicit": True},
        },
    },
    "easter": {
        "selector": REGULAR_SCREEN,
        "title": "Пасха",
        "easter": True,
        "screens": {
            "easter_dawn": {"title": "Пасхальный звон", "anchor": 0.8, "fade": False},
            "easter_square": {"title": "Катание яиц", "anchor": 0.8, "fade": False},
            "easter_rabbit": {"title": "Неожиданный гость", "anchor": 0.8, "fade": False},
            "easter_pysanka": {"title": "Пасхальная роспись", "anchor": 0.8, "fade": False},
            "easter_mist": {"title": "Подарок кролика", "anchor": 0.8, "fade": False, "explicit": True},
            "easter_phoenix": {"title": "Рождение Феникса", "anchor": 0.8, "fade": False, "explicit": True},
            "easter_ziyat": {"title": "Пасха в Зияте", "anchor": 0.8, "fade": False, "explicit": True},
        },
    },
}


def asset(name: str):
    return ALIASES.get(name, name)

def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, **kw)


def raw(args, w, h, ch, input=None):
    """Прогнать ffmpeg и вернуть кадры как (N, h, w, ch) uint8."""
    out = run(["ffmpeg", "-v", "error", *args, "-f", "rawvideo", "-"], input=input).stdout
    return np.frombuffer(out, np.uint8).reshape(-1, h, w, ch)


def dims(path: Path):
    probe = run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=width,height", "-of", "csv=p=0", str(path)])
    return (int(x) for x in probe.stdout.decode().strip().split(","))


def content_box(video: Path, vw: int, vh: int):
    """Границы картинки внутри кадра: генератор кладёт её в 9:16 с чёрными полями."""
    g = raw(["-i", str(video), "-vf", "format=gray", "-frames:v", "1", "-pix_fmt", "gray"],
            vw, vh, 1)[0, :, :, 0].astype(np.float32)
    # по самому яркому пикселю строки, а не по среднему: у тёмного портрета
    # средняя яркость первых строк ниже порога, и срезалась бы сама картинка
    rows, cols = g.max(1), g.max(0)
    top = int(np.argmax(rows > BAR)); bot = vh - int(np.argmax(rows[::-1] > BAR))
    left = int(np.argmax(cols > BAR)); right = vw - int(np.argmax(cols[::-1] > BAR))
    # поля меньше процента считаем шумом, а не полями
    if top + (vh - bot) < vh * 0.01: top, bot = 0, vh
    if left + (vw - right) < vw * 0.01: left, right = 0, vw
    return left, top, right - left, bot - top


def built(name: str, tier: str = "3x"):
    """Готовый файл персонажа в нужном размере, если он уже собран.

    У анимации рядом лежит постер .webp с тем же хешем — сначала ищем webm,
    иначе постер сошёл бы за статику.
    """
    return (next((EXT_NPC / tier).glob(f"{name}.*.webm"), None)
            or next((EXT_NPC / tier).glob(f"{name}.*.webp"), None))


def fresh(name: str, src: Path):
    """Готовый webp новее исходника — пересобирать нечего (прогон видео ~2 мин)."""
    webp = built(name)
    return webp is not None and webp.stat().st_mtime > src.stat().st_mtime


def finalize(name: str, tmp: Path, ext: str, tier: str):
    """Переименовать в <имя>.<хеш содержимого>.<ext>, старые версии убрать."""
    digest = hashlib.sha256(tmp.read_bytes()).hexdigest()[:8]
    final = EXT_NPC / tier / f"{name}.{digest}.{ext}"
    for old in (EXT_NPC / tier).glob(f"{name}.*.web[mp]"):
        if old != final and old != tmp:
            old.unlink()
    tmp.replace(final)
    return final


def bridge(frames, i: int, j: int, w: int, h: int):
    """Кадры перехода из конца петли в начало, синтезированные по движению.

    Не кроссфейд: ffmpeg строит промежуточные кадры оптическим потоком, поэтому
    двоения нет — картинка честно доезжает из одной позы в другую.
    """
    ctx = np.concatenate([frames[j - 4:j], frames[i:i + 4]]).astype(np.uint8)
    out = run(["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
               "-vf", f"minterpolate=fps={FPS * (BRIDGE + 1)}:mi_mode=mci:"
                      "mc_mode=aobmc:me_mode=bidir:vsbmc=1",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], input=ctx.tobytes()).stdout
    g = np.frombuffer(out, np.uint8).reshape(-1, h, w, 3)
    start = 3 * (BRIDGE + 1) + 1
    return g[start:start + BRIDGE]


def build(video: Path, still: Path, original: Path, name: str):
    # апскейл тоже исходник: если видео не зациклилось, персонаж собирается из него
    if fresh(name, video) and fresh(name, still):
        print(f"== {name}: уже собран")
        return name
    print(f"\n== {name}")
    ow, oh = dims(original)
    vw, vh = dims(video)
    # петля считается в самом крупном размере, остальные ужимаются из неё
    OUT_H = TIERS["3x"]
    out_w = round(OUT_H * ow / oh) // 2 * 2

    cx, cy, cw, ch = content_box(video, vw, vh)
    crop = f"crop={cw}:{ch}:{cx}:{cy}," if (cw, ch) != (vw, vh) else ""
    if crop:
        print(f"   чёрные поля срезаны: {vw}x{vh} -> {cw}x{ch}")
    vw, vh = cw, ch

    # Кроп 9:16 не анимируем вовсе. Добрать недостающие бока нечем: куски
    # статичного апскейла дают заметный стык, растяжка краёв — смаз, обрезка по
    # вертикали срезает голову. Годится только видео, уже снятое в пропорциях
    # игры; остальные ждут перегенерации и пока показываются статикой.
    if abs(vw / vh - ow / oh) >= 0.02:
        print(f"   кроп {vw}x{vh} вместо пропорций игры -> статика, нужна перегенерация")
        return None
    vid_w = out_w

    frames = raw(["-i", str(video), "-vf", f"{crop}scale={vid_w}:{OUT_H}", "-pix_fmt", "rgb24"],
                 vid_w, OUT_H, 3)

    # Ищем кусок, который смыкается сам: последний кадр должен стыковаться с
    # первым не хуже, чем соседние кадры между собой. Ни кроссфейда, ни
    # разворота — и то и другое даёт видимый артефакт: кроссфейд усредняет
    # движение и анимация подвисает, разворот пускает движение задом наперёд.
    # Не нашлось — персонаж остаётся статикой, это честнее рывка.
    # именно усреднением, а не прореживанием: каждый восьмой пиксель на
    # искрящейся картинке даёт шум, который завышает порог и пропускает рывок
    small = raw(["-i", str(video), "-vf", f"{crop}scale=64:94,format=gray", "-pix_fmt", "gray"],
                64, 94, 1).reshape(len(frames), -1).astype(np.float32)
    steps = np.abs(np.diff(small, axis=0)).mean(1)
    thr = float(np.percentile(steps, 95))
    d = np.abs(small[:, None, :] - small[None, :, :]).mean(2)

    n = len(small)
    pairs = [(d[i, j], i, j) for i in range(4, n - MIN_LOOP)
             for j in range(i + MIN_LOOP, n - 3)]
    _, i, j = min(pairs)
    loop = frames[i:j]

    # Стык закрываем синтезированными кадрами, если он выпирает. Кроссфейд тут
    # не годится — он усредняет движение и анимация подвисает; разворот пускает
    # движение задом наперёд. Оптический поток честно доводит позу до начальной.
    if d[i, j] > thr:
        loop = np.concatenate([loop, bridge(frames, i, j, vid_w, OUT_H)])
        sm = raw(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{vid_w}x{OUT_H}",
                  "-i", "-", "-vf", "scale=64:94,format=gray", "-pix_fmt", "gray"],
                 64, 94, 1, input=np.concatenate([loop, loop[:1]]).astype(np.uint8).tobytes())
        sm = sm.reshape(-1, 64 * 94).astype(np.float32)
        worst = float(np.abs(np.diff(sm, axis=0)).mean(1)[-BRIDGE - 1:].max())
        if worst > thr:
            print(f"   стык {d[i, j]:.2f} не закрывается даже синтезом "
                  f"({worst:.2f} при пороге {thr:.2f}) -> статика")
            return None
        print(f"   кусок {i}..{j}, стык {d[i, j]:.2f} закрыт {BRIDGE} синтезированными "
              f"кадрами (осталось {worst:.2f} при пороге {thr:.2f})")
    else:
        print(f"   смыкающийся кусок {i}..{j}, стык {d[i, j]:.2f} при пороге {thr:.2f}")

    L = len(loop)
    print(f"   петля {L} кадров ({L / FPS:.2f} c)")

    data = loop.astype(np.uint8).tobytes()
    sizes = []
    for tier, h in TIERS.items():
        w = round(h * ow / oh) // 2 * 2
        (EXT_NPC / tier).mkdir(parents=True, exist_ok=True)
        out = EXT_NPC / tier / f"{name}.tmp"
        # VP9, а не animated webp: тот жмёт покадровой разницей, без компенсации
        # движения, и на том же качестве весит в 2.5 раза больше (10.2 против
        # 4.0 МБ у Амалии при равном PSNR). Плюс декодируется аппаратно.
        run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
             "-s", f"{out_w}x{OUT_H}", "-r", str(FPS), "-i", "-",
             "-vf", f"scale={w}:{h}", "-sws_flags", "lanczos",
             "-c:v", "libvpx-vp9", "-crf", "24", "-b:v", "0", "-row-mt", "1",
             "-pix_fmt", "yuv420p", "-an", "-f", "webm", str(out)], input=data)
        out = finalize(name, out, "webm", tier)
        # Постер — первый кадр под тем же хешем: расширение ставит его фоном,
        # пока видео не декодировалось, иначе на кадр-два виден оригинал.
        poster = out.with_suffix(".webp")
        run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
             "-s", f"{out_w}x{OUT_H}", "-i", "-", "-frames:v", "1",
             "-vf", f"scale={w}:{h}", "-sws_flags", "lanczos",
             "-quality", "90", "-f", "webp", str(poster)], input=loop[0].astype(np.uint8).tobytes())
        sizes.append(f"{tier} {w}x{h} {out.stat().st_size / 1e6:.2f}M"
                     f"+{poster.stat().st_size / 1e3:.0f}K")
    print(f"   {', '.join(sizes)}")
    return name


def build_still(still: Path, original: Path, name: str):
    """Заглушка для персонажа без видео: тот же апскейл, но в пропорциях игры."""
    if fresh(name, still):
        print(f"== {name}: уже собран")
        return name
    ow, oh = dims(original)
    # апскейл может лежать в 9:16 с чёрными полями — тем же кадром, что уходит
    # генератору видео. Поля срезаем, иначе портрет выйдет сплющенным.
    sw, sh = dims(still)
    cx, cy, cw, ch = content_box(still, sw, sh)
    crop = f"crop={cw}:{ch}:{cx}:{cy}," if (cw, ch) != (sw, sh) else ""
    sizes = []
    for tier, h in TIERS.items():
        w = round(h * ow / oh) // 2 * 2
        (EXT_NPC / tier).mkdir(parents=True, exist_ok=True)
        webp = EXT_NPC / tier / f"{name}.tmp"
        # один кадр весит копейки, поэтому без потерь вовсе
        run(["ffmpeg", "-v", "error", "-y", "-i", str(still),
             "-vf", f"{crop}scale={w}:{h}", "-sws_flags", "lanczos",
             "-lossless", "1", "-f", "webp", str(webp)])
        webp = finalize(name, webp, "webp", tier)
        sizes.append(f"{tier} {webp.stat().st_size / 1e3:.0f}K")
    print(f"== {name}: статика {', '.join(sizes)}")
    return name


def fade_edges(image, only_top: bool):
    """Увести края картинки в чёрный: сверху шире, с остальных сторон узко."""
    h, w = image.shape[:2]

    def ramp(size, start, end):
        at = np.arange(size) / size
        edge = np.clip(np.minimum(at / start, (1 - at - 1 / size) / end), 0, 1)
        return edge * edge * (3 - 2 * edge)
    if only_top:
        at = np.clip(np.arange(h) / h / 0.1, 0, 1)
        mask = np.broadcast_to((at * at * (3 - 2 * at))[:, None], (h, w))
    else:
        mask = ramp(h, 0.16, 0.06)[:, None] * ramp(w, 0.06, 0.06)[None, :]
    return (image * mask[..., None]).round().astype(np.uint8)


def finalize_loading(name: str, tmp: Path):
    digest = hashlib.sha256(tmp.read_bytes()).hexdigest()[:8]
    final = tmp.with_name(f"{name}.{digest}.webp")
    for old in tmp.parent.glob(f"{name}.*.webp"):
        if old != final:
            old.unlink()
    tmp.replace(final)
    return f"loading/{final.name}"


def build_screen(name: str, spec: dict, out: Path):
    source = next(LOADING_SRC.glob(f"{name}.*"))
    w, h = dims(source)
    image = raw(["-i", str(source), "-pix_fmt", "rgb24"], w, h, 3)[0]
    if spec["fade"]:
        image = fade_edges(image, spec["fade"] == "top")
    paths = {}
    for kind, filters in {"path": "null", "thumb": "scale=192:-2:flags=lanczos"}.items():
        tmp = out / f"{name}.{kind}.tmp"
        run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
             "-s", f"{w}x{h}", "-i", "-", "-vf", filters, "-c:v", "libwebp",
             "-quality", "88", "-f", "webp", str(tmp)], input=image.tobytes())
        paths[kind] = finalize_loading(name if kind == "path" else f"{name}_thumb", tmp)
    return {"title": spec["title"], "anchor": spec["anchor"], "aspect": round(w / h, 3),
            "explicit": spec.get("explicit", False), **paths}


def build_screens(screens_spec, out: Path):
    with ThreadPoolExecutor(6) as pool:
        built_screens = pool.map(lambda item: build_screen(*item, out), screens_spec.items())
        return dict(zip(screens_spec, built_screens))


def build_loading():
    """Экраны загрузки: webp, миниатюра для выбора и таблица для расширения."""
    out = EXT_NPC / "loading"
    out.mkdir(parents=True, exist_ok=True)
    seasons = {season: {**spec, "screens": build_screens(spec["screens"], out)}
               for season, spec in LOADING_SEASONS.items()}
    tmp = out / "logo.tmp"
    run(["ffmpeg", "-v", "error", "-y", "-i", str(LOADING_SRC / "logo.png"),
         "-c:v", "libwebp", "-lossless", "1", "-f", "webp", str(tmp)])
    return {"logo": finalize_loading("logo", tmp), "seasons": seasons}


def main():
    # needs-regen/ намеренно мимо glob: там видео с артефактами генератора,
    # персонажи из него получают статичный апскейл, пока не будет чистого дубля
    videos = {v.stem: v for v in (SRC / "Video").glob("*.mp4")}
    names = []
    for original in sorted((SRC / "Original").glob("*.jpg")):
        name = original.stem
        still = next((SRC / "Upscaled").glob(f"{name}.*"), None)
        if still is None:
            print(f"!! нет апскейла для {name}, пропуск")
            continue
        done = build(videos[name], still, original, name) if name in videos else None
        names.append(done or build_still(still, original, name))

    served = sorted(names + [a for a, n in ALIASES.items() if n in names])
    rules = [{
        "id": i,
        "priority": 1,
        "action": {"type": "redirect",
                   "redirect": {"extensionPath": f"/npc/3x/{built(asset(n)).stem}.webp"}},
        "condition": {"urlFilter": f"||i.mist-game.ru/npc/{n}.jpg",
                      "resourceTypes": ["image"]},
    } for i, n in enumerate(served, 1)]
    (EXTENSION / "rules.json").write_text(
        json.dumps(rules, indent=2, ensure_ascii=False) + "\n")
    write_extension(served)
    print(f"\nrules.json: {len(rules)} персонажей")


def write_extension(names):
    """Записать таблицу файлов и версию расширения, собрать архив для магазина.

    Версия — время сборки, поэтому растёт всегда.
    """
    version = time.strftime("%Y.%m.%d.%H%M")
    portraits = {n: {t: f"{t}/{built(asset(n), t).name}" for t in TIERS} for n in names}
    tables = {"PORTRAIT_FILES": portraits, "LOADING": build_loading()}
    (EXTENSION / "assets.js").write_text(assets_script(tables))

    path = EXTENSION / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["version"] = ".".join(str(int(part)) for part in version.split("."))
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")

    pack_all(manifest, tables)


def pack_all(manifest, tables):
    DIST.mkdir(exist_ok=True)
    firefox = {key: value for key, value in manifest.items() if key != "minimum_chrome_version"}
    pack_extension("mist-overhaul-chrome.zip", manifest, tables)
    pack_extension("mist-overhaul-firefox.zip", {**firefox, **FIREFOX}, tables)


def pack_ready():
    """Собрать архивы из готовой папки extension, ничего не пересчитывая."""
    script = (EXTENSION / "assets.js").read_text()
    tables = {name: json.loads(table) for name, table in
              re.findall(r"^const (\w+) = (.*?);$", script, re.S | re.M)}
    pack_all(json.loads((EXTENSION / "manifest.json").read_text()), tables)


def assets_script(tables):
    return "\n".join(f"const {name} = {json.dumps(table, ensure_ascii=False, indent=2)};\n"
                     for name, table in tables.items())


def packed_media(tables):
    """Файлы из npc/, на которые ссылаются таблицы, и постеры анимаций."""
    portraits = {path for tiers in tables["PORTRAIT_FILES"].values() for path in tiers.values()}
    posters = {str(Path(path).with_suffix(".webp")) for path in portraits}
    screens = {screen[kind] for spec in tables["LOADING"]["seasons"].values()
               for screen in spec["screens"].values() for kind in ("path", "thumb")}
    return sorted(portraits | posters | screens | {tables["LOADING"]["logo"]})


def pack_extension(archive_name, manifest, tables):
    generated = {"manifest.json": json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                 "assets.js": assets_script(tables)}
    files = [EXTENSION / name for name in ("content.js", "clan-site.js", "npc.css", "rules.json")]
    files += sorted((EXTENSION / "icons").glob("*.png"))
    files += [EXT_NPC / path for path in packed_media(tables)]
    archive = DIST / archive_name
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_STORED) as pack:
        for name, text in generated.items():
            pack.writestr(name, text)
        for file in files:
            pack.write(file, file.relative_to(EXTENSION))
    print(f"{archive_name}: {manifest['version']}, {archive.stat().st_size / 1e6:.0f} МБ")


if __name__ == "__main__":
    pack_ready() if "--pack" in sys.argv else main()
