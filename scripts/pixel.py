"""Utilidades para dibujar los objetos: coordenadas de 64 x 64 y resultado de 24 x 24.

Cada capa se pasa por separado a la rejilla final, con sus colores y su contorno.
Reducir el dibujo ya compuesto lo emborronaría. El estilo está en isaac.py.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import isaac

CELL = 64
S = 8
COLS = 12
INK = (30, 20, 28)
BASE = Path(__file__).parent / 'sprites' / 'base-atlas.png'

GOLD = ['#3a1d05', '#b06c10', '#eba922', '#ffd95a', '#fff8cc']
STEEL = ['#15181f', '#4a525f', '#8d98a6', '#cfd8e0', '#ffffff']
LEAD = ['#101116', '#2f333c', '#555b67', '#80889a', '#b9c0cc']
RUST = ['#1f0d06', '#5b2a12', '#9c4d1d', '#c9793a', '#e8b27c']
BRONZE = ['#1e0f06', '#6b3a17', '#b06a2c', '#dc9c55', '#fbd9a4']
BLACK = ['#050507', '#17171f', '#2f303c', '#565a6b', '#a9afc2']
BLUE = ['#071233', '#143a8c', '#2f74d8', '#6fb4ff', '#e2f3ff']
ICE = ['#0c2a4a', '#2c6fa6', '#66b7e3', '#b3e6fa', '#ffffff']
GREEN = ['#06210f', '#17602b', '#37a245', '#86dc6a', '#ecffd0']
PURPLE = ['#170a33', '#48208a', '#8443cf', '#bf8bf5', '#f5e6ff']
RED = ['#2a0508', '#86101b', '#d62e33', '#ff7a6b', '#ffe3da']
PINK = ['#3a0c26', '#a22c66', '#ea6aa0', '#ffaccb', '#fff0f6']
ORANGE = ['#331003', '#a13a08', '#ee7414', '#ffb347', '#fff0c4']
WHITE = ['#2b2f3f', '#8790a8', '#d3daea', '#f3f6ff', '#ffffff']
TEAL = ['#04211f', '#0f5e57', '#249e8e', '#6edcc4', '#e0fff6']
BONE = ['#2c2113', '#8a744f', '#d2bd8f', '#f1e4c0', '#fffdf0']
STONE = ['#1c1b1c', '#55524f', '#8c8883', '#bab6ae', '#e6e2da']


def rgb(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(c, str) else tuple(c[:3])


def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


def _names():
    return """die coffee clover horseshoe hourglass magnifier coin moneybag piggybank pocketwatch compass mirror
heart bandage firstaid pill syringe poison manapotion elixir candle matchbox lantern lightbulb
battery magnet key padlock bell whistle megaphone dicecup acecard eightball duck paperplane
dagger sword axe mace crossbow shield helmet gauntlet bomb dynamite beartrap boomerang
slingshot shuriken grapplinghook whip hammer wrench scissors sawblade anvil anchor cannonball knuckles
boxingglove bullseye binoculars telescope periscope radar stopwatch metronome scales quill inkbottle scroll
crystalball eyeball thirdeye xrayglasses glasses3d monocle blindfold crown papercrown jesterhat wizardhat tophat
halo devilhorns skull ghost batwings angelwings phoenixfeather dragonegg lightning tornado snowflake fireball
moon sun shootingstar blackhole ruby diamond wand spellbook mysticcoin voodoodoll tarot ring
apple chili garlic mushroom tooth fishbone cheese teacup sugarcube icecube brick gear
spring paperclip safetypin button spool yarn sock wingedboot spider scarab owl blackcat
crow snake scorpion octopus turtleshell rabbitfoot cactus rose trophy medal brasskey radio""".split()


BASE_NAMES = _names()
_atlas = Image.open(BASE).convert('RGBA')


# Dibujos originales cuyos huecos (asas, anillas, entre las patas) quedaron rellenos de blanco.
HOLLOW = set("""coffee key brasskey padlock whistle crossbow beartrap slingshot grapplinghook scissors sawblade anchor
knuckles scales halo ring gear spring paperclip safetypin teacup rabbitfoot trophy crow lantern""".split())


def base(name):
    i = BASE_NAMES.index(name)
    x, y = i % COLS * CELL, i // COLS * CELL
    img = _atlas.crop((x, y, x + CELL, y + CELL))
    return _pierce(img) if name in HOLLOW else img


def _pierce(img):
    a = np.asarray(img).copy()
    white = Image.fromarray(((a[..., :3].min(-1) >= 236) & (a[..., 3] > 200)).astype('uint8') * 255)
    holes = np.zeros((CELL, CELL), bool)
    for y in range(CELL):
        for x in range(CELL):
            if white.getpixel((x, y)) == 255:
                ImageDraw.floodfill(white, (x, y), 100)
                spot = np.asarray(white) == 100
                white.paste(0, mask=Image.fromarray(spot.astype('uint8') * 255))
                if spot.sum() >= 12 and a[spot][:, :3].std() < 5.5:
                    holes |= spot
    near = np.asarray(Image.fromarray(holes.astype('uint8') * 255).filter(ImageFilter.MaxFilter(3))) > 0
    a[holes | (near & (a[..., :3].min(-1) > 170)), 3] = 0
    return Image.fromarray(a, 'RGBA')


def _hsv(img):
    return np.asarray(img.convert('RGB').convert('HSV')).astype(float)


def hue(img, lo, hi, sat=0.25, val=0.0):
    """Máscara de los píxeles cuyo tono (en grados) cae entre lo y hi, pasando por 0 si lo > hi."""
    h, s, v = np.moveaxis(_hsv(img), 2, 0)
    h = h * 360 / 255
    inside = (h >= lo) & (h <= hi) if lo <= hi else (h >= lo) | (h <= hi)
    return inside & (s / 255 >= sat) & (v / 255 >= val)


def grey(img, sat=0.25):
    return _hsv(img)[..., 1] / 255 < sat


def ramp(img, colors, mask=None, gain=1.0):
    """Cambia el material: conserva el sombreado y sustituye la paleta."""
    if isinstance(img, str):
        img = base(img)
    a = np.asarray(img).astype(float).copy()
    lum = a[..., :3] @ [0.3, 0.55, 0.15]
    sel = a[..., 3] > 40
    if mask is not None:
        sel &= mask
    if not sel.any():
        return img
    lo, hi = np.percentile(lum[sel], [2, 98])
    t = np.clip((lum - lo) / max(hi - lo, 1) * gain, 0, 1) * (len(colors) - 1)
    pal = np.array([rgb(c) for c in colors], float)
    i = np.clip(t.astype(int), 0, len(colors) - 2)
    f = (t - i)[..., None]
    out = pal[i] * (1 - f) + pal[i + 1] * f
    a[sel, :3] = out[sel]
    return Image.fromarray(a.astype('uint8'), 'RGBA')


def smooth(pts, n=8):
    """Redondea un polígono cerrado (Catmull-Rom)."""
    out, m = [], len(pts)
    for i in range(m):
        p0, p1, p2, p3 = (np.array(pts[(i + d) % m], float) for d in (-1, 0, 1, 2))
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(tuple(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)))
    return out


def fade(img, k):
    a = np.asarray(img).astype(float).copy()
    a[..., 3] *= k
    return Image.fromarray(a.astype('uint8'), 'RGBA')


class _Pen:
    """ImageDraw que aplica el encuadre del objeto (escala y desplazamiento) a lo que se dibuja."""

    def __init__(self, image, view):
        self.d = ImageDraw.Draw(image)
        self.k, self.x, self.y = view[0], view[1] * S, view[2] * S

    def _at(self, pts):
        flat = list(np.asarray(pts, float).reshape(-1, 2))
        return [(u * self.k + self.x, v * self.k + self.y) for u, v in flat]

    def polygon(self, pts, fill):
        self.d.polygon(self._at(pts), fill=fill)

    def ellipse(self, box, fill):
        self.d.ellipse(self._at(box), fill=fill)

    def rounded_rectangle(self, box, r, fill):
        self.d.rounded_rectangle(self._at(box), r * self.k, fill=fill)

    def line(self, pts, fill, width, joint):
        self.d.line(self._at(pts), fill=fill, width=max(1, round(width * self.k)), joint=joint)


def framed(draw):
    """Dibuja un objeto dos veces: la primera lo mide y la segunda lo centra y lo ajusta a la celda.

    Así todos ocupan lo mismo y ninguno queda cortado, sean cuales sean sus coordenadas.
    """
    Art.view, Art.boxes = (0.5, 16, 16), []
    b = np.array(draw().parts)
    x0, y0, x1, y1 = b[:, 0].min(), b[:, 1].min(), b[:, 2].max(), b[:, 3].max()
    w, h = x1 - x0, y1 - y0
    k = min(1.35, 56 / max(w, h))
    Art.view, Art.boxes = (k, 32 - k * (x0 + x1) / 2, 32 - k * (y0 + y1) / 2), None
    art = draw()
    Art.view = (1, 0, 0)
    return art


class Art:
    # Encuadre de la rejilla final. El dibujo en grande (`im`) no lo usa: puede ser pieza de otro objeto.
    view = (1, 0, 0)
    boxes = None

    def __init__(self):
        self.im = Image.new('RGBA', (CELL * S, CELL * S))
        self.grid = np.full((isaac.SIZE, isaac.SIZE), -1)
        self.keep = np.zeros_like(self.grid, bool)
        self.parts = []

    # -- piezas del atlas -------------------------------------------------
    def spr(self, img, x=32, y=32, k=1.0, rot=0, flip=False, kx=None, edge=False, behind=False):
        """Coloca un sprite con el centro en (x, y). `edge` lo separa de lo que tiene debajo."""
        if isinstance(img, str):
            img = base(img)
        if flip:
            img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        w, h = int(CELL * S * (kx or k)), int(CELL * S * k)
        img = img.resize((w, h), Image.Resampling.BICUBIC)
        if rot:
            img = img.rotate(rot, Image.Resampling.BICUBIC, expand=True)
        layer = Image.new('RGBA', self.im.size)
        layer.paste(img, (int(x * S - img.width / 2), int(y * S - img.height / 2)))
        z, dx, dy = self.view
        fit = img.resize((max(1, round(img.width * z)), max(1, round(img.height * z))), Image.Resampling.BICUBIC)
        placed = Image.new('RGBA', self.im.size)
        placed.paste(fit, (int((x * z + dx) * S - fit.width / 2), int((y * z + dy) * S - fit.height / 2)))
        self._measure(placed.getchannel('A').point(lambda v: 255 if v > 110 else 0))
        cells = isaac.sprite_layer(placed)
        full = cells >= 0
        cells[isaac.ring(full) & (self.grid != -1)] = -2
        free = self.grid == -1 if behind else cells != -1
        self.grid[free] = cells[free]
        self.keep[free] = False
        if edge:
            layer = self._edge(layer, 1.3)
        self.im = Image.alpha_composite(layer, self.im) if behind else Image.alpha_composite(self.im, layer)
        return self

    def _measure(self, mask):
        box = mask.getbbox()
        if self.boxes is not None and box:
            z, dx, dy = self.view
            self.parts.append([(box[0] / S - dx) / z, (box[1] / S - dy) / z, (box[2] / S - dx) / z, (box[3] / S - dy) / z])

    @staticmethod
    def _edge(layer, w):
        r = int(w * S) // 2 * 2 + 1
        small = layer.getchannel('A').resize((CELL * 2, CELL * 2)).filter(ImageFilter.MaxFilter(max(3, int(w * 2) // 2 * 2 + 1)))
        halo = Image.new('RGBA', layer.size, INK + (0,))
        halo.putalpha(small.resize(layer.size, Image.Resampling.BICUBIC))
        return Image.alpha_composite(halo, layer)

    # -- trazos nuevos ----------------------------------------------------
    def _fill(self, draw_mask, c, o, shade, alpha=255):
        big = Image.new('L', self.im.size)
        draw_mask(ImageDraw.Draw(big))
        box = big.getbbox()
        if not box:
            return self
        if o:
            m = big.resize((CELL * 4, CELL * 4)).filter(ImageFilter.MaxFilter(int(o * 4) * 2 + 1)).resize(self.im.size, Image.Resampling.BICUBIC)
            ink = Image.new('RGBA', self.im.size, mix(c, INK, 0.84) + (0,))
            ink.putalpha(m)
            self.im = Image.alpha_composite(self.im, ink)
        if alpha > 100:
            fit = Image.new('L', self.im.size)
            draw_mask(_Pen(fit, self.view))
            self._measure(fit)
            self._stamp(fit, c, o, shade)
        col = self._shading(big, c, shade)
        rgba = np.dstack([col, np.asarray(big).astype(float) * alpha / 255]).astype('uint8')
        self.im = Image.alpha_composite(self.im, Image.fromarray(rgba, 'RGBA'))
        return self

    def _stamp(self, mask, c, o, shade):
        """La misma forma en la rejilla final: tonos planos de una rampa y borde de tinta."""
        n = isaac.SIZE
        full = np.asarray(mask.resize((n, n), Image.Resampling.BOX)) > 115
        if not full.any():
            return
        if o >= 1:
            split = isaac.ring(full) & (self.grid != -1)
            self.grid[split] = -2
            self.keep[split] = False
        self.keep[full] = False
        step = np.zeros((n, n), int)
        ys, xs = np.nonzero(full)
        side = min(np.ptp(ys), np.ptp(xs)) + 1
        if shade >= 0.15 and side >= 4:
            at = ((np.arange(n) + 0.5) * CELL * 4 / n).astype(int)
            lit = self._light(mask)[np.ix_(at, at)]
            step = np.where(lit > 0.17, 1, np.where(lit < -0.16, -1, 0))
        tones = np.array([isaac.tone(rgb(c), d) for d in (-1, 0, 1)])
        self.grid[full] = tones[step[full] + 1]

    @staticmethod
    def _light(mask):
        """Volumen: trata la silueta como un relieve hinchado, iluminado desde arriba a la izquierda."""
        n = CELL * 4
        small = mask.resize((n, n), Image.Resampling.BOX)
        x0, y0, x1, y1 = small.getbbox()
        size = min(x1 - x0, y1 - y0)
        height = sum(np.asarray(small.filter(ImageFilter.GaussianBlur(size * k)), float) for k in (0.04, 0.1, 0.2)) / 765
        gy, gx = np.gradient(height * size)
        yy, xx = np.mgrid[0:n, 0:n]
        fall = 0.4 * (xx - x0) / max(x1 - x0, 1) + 0.6 * (yy - y0) / max(y1 - y0, 1) - 0.5
        lit = np.clip((gx * 0.55 + gy * 0.85) * 0.85, -0.5, 0.5) - fall * 0.3
        soft = Image.fromarray(np.clip((lit + 1) * 127, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.5))
        return np.asarray(soft, float) / 127 - 1

    def _shading(self, mask, c, shade):
        n = CELL * 4
        yy, xx = np.mgrid[0:n, 0:n]
        lit = self._light(mask)
        # Escalones con un ligero tramado entre ellos, como el del atlas.
        dither = (((xx // 4 + yy // 4) % 2) - 0.5) * 0.045
        t = np.clip(0.5 + np.round((lit + dither) * 11) / 11, 0, 1) * 4
        k = min(shade * 2.6, 1.0)
        pal = np.array([mix(c, '#170c2c', 0.6 * k), mix(c, '#2a1240', 0.3 * k), rgb(c), mix(c, '#fff0c8', 0.22 * k), mix(c, '#fffdf4', 0.6 * k)], float)
        i = np.clip(t.astype(int), 0, 3)
        f = (t - i)[..., None]
        col = pal[i] * (1 - f) + pal[i + 1] * f
        return np.clip(col, 0, 255).repeat(S // 4, 0).repeat(S // 4, 1)

    def poly(self, pts, c, o=1.2, shade=0.35, alpha=255):
        return self._fill(lambda d: d.polygon([(x * S, y * S) for x, y in pts], fill=255), c, o, shade, alpha)

    def blob(self, pts, c, o=1.2, shade=0.35, alpha=255):
        """Polígono de contorno redondeado."""
        return self.poly(smooth(pts), c, o, shade, alpha)

    def ell(self, x, y, rx, ry, c, o=1.2, shade=0.35, alpha=255):
        return self._fill(lambda d: d.ellipse([(x - rx) * S, (y - ry) * S, (x + rx) * S, (y + ry) * S], fill=255), c, o, shade, alpha)

    def rect(self, x0, y0, x1, y1, c, r=0, o=1.2, shade=0.3, alpha=255):
        return self._fill(lambda d: d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], r * S, fill=255), c, o, shade, alpha)

    def line(self, pts, c, w=2, o=0.0, shade=0.12, alpha=255):
        w = max(w, 2.5 / self.view[0])  # más fina no llega a llenar ningún píxel de la rejilla

        def paint(d):
            p = [(x * S, y * S) for x, y in pts]
            d.line(p, fill=255, width=int(w * S), joint='curve')
            for x, y in p:
                d.ellipse([x - w * S / 2, y - w * S / 2, x + w * S / 2, y + w * S / 2], fill=255)
        return self._fill(paint, c, o, shade, alpha)

    def curve(self, fn, c, w=2, o=0.0, n=40, shade=0.12):
        return self.line([fn(i / n) for i in range(n + 1)], c, w, o, shade)

    def arc(self, x, y, r, a0, a1, c, w=2, o=0.0, ry=None):
        ry = ry or r
        f = lambda t: (x + r * np.cos(np.radians(a0 + (a1 - a0) * t)), y + ry * np.sin(np.radians(a0 + (a1 - a0) * t)))
        return self.curve(f, c, w, o)

    # -- motivos que se repiten --------------------------------------------
    def pix(self, x, y, rows, colors, ink=True):
        """Sello dibujado píxel a píxel, centrado en (x, y). Cada letra es un color; '.' es vacío."""
        rows = rows.split() if isinstance(rows, str) else rows
        h, w = len(rows), max(map(len, rows))
        n = isaac.SIZE
        # Se arrima hacia dentro si no cabe con su contorno.
        z, dx, dy = self.view
        if self.boxes is not None:
            a, b = (w + 1) * CELL / n / 2, (h + 1) * CELL / n / 2
            self.parts.append([x - a, y - b, x + a, y + b])
        x, y = x * z + dx, y * z + dy
        left = int(np.clip(round(x * n / CELL - w / 2), 1, max(1, n - 1 - w)))
        top = int(np.clip(round(y * n / CELL - h / 2), 1, max(1, n - 1 - h)))
        cells = np.full((n, n), -1)
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                u, v = left + i, top + j
                if ch != '.' and 0 <= u < n and 0 <= v < n:
                    cells[v, u] = -2 if ch == '#' else isaac.tone(rgb(colors[ch]), 0)
        if ink:
            cells[isaac.ring(cells >= 0) & (cells == -1) & (self.grid != -1)] = -2
        self.grid[cells != -1] = cells[cells != -1]
        self.keep |= cells != -1
        return self

    def spark(self, x, y, r=5, c='#fbf6e4', o=0):
        big = ['..c..', '..c..', 'ccwcc', '..c..', '..c..']
        return self.pix(x, y, big if r >= 6 else ['.c.', 'cwc', '.c.'], {'c': c, 'w': '#fbf6e4'}, ink=False)

    def star(self, x, y, r, c='#ffcf3f', o=1.2, n=5, inner=0.45, rot=-90):
        if r <= 9 and n == 5:
            return self.pix(x, y, '..c.. ccccc .ccc. .c.c.' if r >= 5 else '.c. ccc c.c', {'c': c}, ink=o > 0)
        pts = []
        for i in range(n * 2):
            a, q = np.radians(rot + i * 180 / n), r if i % 2 == 0 else r * inner
            pts.append((x + q * np.cos(a), y + q * np.sin(a)))
        return self.poly(pts, c, o)

    def bolt(self, x, y, k=1.0, c='#f2cd50', o=1.2):
        if k < 1.4:
            return self.pix(x, y, '...ll ..ll. .lll. lllll .lld. .ld.. .l...', {'l': c, 'd': mix(c, '#5e3c12', 0.3)})
        p = [(3, -12), (-7, 2), (-1, 2), (-4, 12), (7, -3), (1, -3)]
        return self.poly([(x + a * k, y + b * k) for a, b in p], c, o)

    def bang(self, x, y, k=1.0, c='#ffffff', o=1.0):
        self.poly([(x - 2.4 * k, y - 9 * k), (x + 2.4 * k, y - 9 * k), (x + 1.4 * k, y + 2 * k), (x - 1.4 * k, y + 2 * k)], c, o, 0.05)
        return self.ell(x, y + 6 * k, 2.1 * k, 2.1 * k, c, o, 0.05)

    def zed(self, x, y, c='#b0d4ea'):
        return self.pix(x, y, 'zzzzzz zzzzzz ...zz. ..zz.. .zz... zzzzzz zzzzzz', {'z': c})

    def plus(self, x, y, k=1.0, c='#ffffff', o=1.0):
        a, b = 6 * k, 2.1 * k
        return self.poly([(x - b, y - a), (x + b, y - a), (x + b, y - b), (x + a, y - b), (x + a, y + b), (x + b, y + b), (x + b, y + a), (x - b, y + a), (x - b, y + b), (x - a, y + b), (x - a, y - b), (x - b, y - b)], c, o, 0.12)

    def spiral(self, x, y, r, c='#ffffff', w=2, turns=2.3, o=0.0):
        return self.curve(lambda t: (x + r * t * np.cos(t * turns * 2 * np.pi), y + r * t * np.sin(t * turns * 2 * np.pi)), c, w, o, 70)

    def aureole(self, x, y, c='#ffd75a'):
        """Aureola de santo: la marca de los objetos «eternos»."""
        return self.pix(x, y, '.ccccccccc. cc.......cc .ccccccccc.', {'c': c})

    def cloud(self, x, y, k=1.0, c='#dfe5ee', o=1.2, alpha=255):
        blobs = [(-10, 3, 8), (0, -3, 10), (10, 3, 8), (0, 5, 9)]

        def paint(d):
            for a, b, r in blobs:
                cx, cy, q = x + a * k, y + b * k, r * k
                d.ellipse([(cx - q) * S, (cy - q) * S, (cx + q) * S, (cy + q) * S], fill=255)
        return self._fill(paint, c, o, 0.3, alpha)

    def horns(self, x, y, k=1.0, c='#d3262f'):
        self.poly([(x - 9 * k, y), (x - 11 * k, y - 11 * k), (x - 3 * k, y - 3 * k)], c)
        return self.poly([(x + 9 * k, y), (x + 11 * k, y - 11 * k), (x + 3 * k, y - 3 * k)], c)

    def flame(self, x, y, k=1.0, c='#ff7a1c', c2='#ffe05a'):
        p = smooth([(2, -16), (3, -8), (9, -3), (10, 5), (6, 12), (-1, 13), (-8, 10), (-10, 3), (-8, -6), (-4, -1), (-3, -9)])
        self.poly([(x + a * k, y + b * k) for a, b in p], c, 1.2, 0.16)
        return self.poly([(x + a * k * 0.5, y + 5 * k + b * k * 0.5) for a, b in p], c2, 0, 0.08)

    def drop(self, x, y, k=1.0, c='#5bd14a', o=1.0):
        a = [np.radians(v) for v in range(-20, 201, 20)]
        return self.poly([(x, y - 9 * k)] + [(x + 5 * k * np.cos(v), y + 5 * k * np.sin(v)) for v in a], c, o)

    def crack(self, pts, c='#1c1418', w=1.5):
        return self.line(pts, c, w)

    def sprite(self):
        """El dibujo en grande, para usarlo como pieza de otro."""
        return self.im.resize((CELL, CELL), Image.Resampling.BOX)

    def done(self):
        return isaac.to_image(self.grid, self.keep)
