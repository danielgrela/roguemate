"""Genera el atlas de objetos: los 144 dibujos originales más los que se añaden aquí.

    python scripts/build-sprites.py        (necesita Pillow y NumPy)

Escribe public/items-atlas.png y src/lib/itemSprites.ts, que deben ir siempre a la par.
Para un objeto nuevo, añade una función con @new al final: el orden fija su sitio en el atlas.
"""
from pathlib import Path

from PIL import Image

import isaac
from handmade import HAND
from pixel import *  # noqa: F403

ROOT = Path(__file__).parent.parent
EIGHT = '.wwwww. wwkkkww wwkwkww wwkkkww wwkwkww wwkkkww .wwwww.'
NEW = {}


def new(name, item):
    """`item` es el número del objeto en el catálogo; solo sirve de referencia al leer."""
    def wrap(fn):
        assert name not in NEW and name not in BASE_NAMES, name
        NEW[name] = (item, fn)
        return fn
    return wrap


def recolor(name, item, src, pal, mask=None, extra=None):
    """Mismo objeto en otro material, con un detalle propio si se indica."""
    def draw():
        img = base(src)
        a = Art().spr(ramp(img, pal, mask(img) if mask else None))
        return extra(a) if extra else a
    new(name, item)(draw)


def pair(name, item, src, pal=None, k=0.72):
    new(name, item)(lambda: Art().spr(ramp(src, pal) if pal else src, 41, 24, k, edge=True).spr(src, 23, 40, k, edge=True))


def kg(a, x, y, k):
    return a.pix(x, y, 'k.k.kkk kk..k.. kk..k.k k.k.kkk', {'k': '#fbf6e4'}, ink=False)


# --- Cocina y despensa ------------------------------------------------------


@new('beer', 245)
def _():
    a = Art().arc(46, 38, 10, -90, 90, '#cfd8e0', 5, 1.2)
    a.rect(14, 18, 46, 58, '#f0a01e', 4)
    for x in (22, 30, 38):
        a.rect(x - 1.5, 26, x + 1.5, 52, '#ffd676', 1, 0)
    a.rect(12, 54, 48, 60, '#cfd8e0', 2)
    for x, r in ((16, 7), (26, 9), (37, 8), (45, 5)):
        a.ell(x, 16, r, r * 0.85, '#fff8e6', 1.2, 0.15)
    return a.ell(27, 19, 17, 4, '#fff8e6', 0, 0.05).drop(19, 27, 0.7, '#fff8e6', 0)


@new('sugar-rush', 236)
def _():
    return Art().spr('sugarcube', 25, 40, 0.72).spr('syringe', 41, 24, 0.72, edge=True).spark(12, 14, 6)


recolor('garlic-black', 83, 'garlic', BLACK)


@new('garlic-spicy', 156)
def _():
    return Art().spr(ramp('garlic', RED), 28, 34, 0.88).spr('chili', 45, 42, 0.62, edge=True)


@new('garlic-raw', 189)
def _():
    a = Art().line([(32, 20), (30, 8), (24, 3)], '#4fae3d', 4, 1).line([(32, 20), (37, 9), (45, 6)], '#6cc94f', 4, 1)
    return a.spr(ramp('garlic', ['#1b2a12', '#6d8a3e', '#b9cf7c', '#eaf3c0', '#ffffff']), 32, 37, 0.85)


recolor('apple-gold', 279, 'apple', GOLD, lambda i: hue(i, 330, 25, 0.35), lambda a: a.spark(49, 16, 7))

# --- Luz ---------------------------------------------------------------------


@new('lighthouse', 244)
def _():
    a = Art().poly([(34, 15), (62, 4), (62, 26)], '#ffe98a', 0, 0.1, 210).poly([(30, 15), (2, 8), (2, 22)], '#ffe98a', 0, 0.1, 140)
    a.poly([(24, 22), (40, 22), (45, 58), (19, 58)], '#f4f1ea')
    a.poly([(23.2, 28), (40.8, 28), (42, 37), (22, 37)], '#d8323a', 0).poly([(20.8, 46), (43.2, 46), (44.4, 55), (19.6, 55)], '#d8323a', 0)
    a.rect(21, 19, 43, 23, '#5a6272', 1).rect(26, 10, 38, 19, '#ffd84a', 1).poly([(23, 10), (32, 2), (41, 10)], '#d8323a')
    return a.ell(32, 59, 22, 3.5, '#6b6f78')


recolor('bulb-led', 277, 'lightbulb', ['#0b3a3f', '#1f9fae', '#66e6ee', '#c8fdff', '#ffffff'], lambda i: hue(i, 25, 70, 0.12),
        lambda a: a.rect(27, 24, 30, 36, '#2f6cff', 1, 0.8).rect(34, 24, 37, 36, '#35d06a', 1, 0.8).ell(28.5, 22, 2.6, 2.6, '#ffffff', 0.6).ell(35.5, 22, 2.6, 2.6, '#ffffff', 0.6))


@new('match-spicy', 274)
def _():
    a = Art().line([(14, 58), (34, 27)], '#e3bd7f', 5, 1.2).flame(38, 19, 1.05, '#e8292f', '#ffb02e')
    return a.spr('chili', 47, 47, 0.55, edge=True)


@new('match-single', 296)
def _():
    return Art().line([(12, 56), (46, 16)], '#ecc98d', 6, 1.4).ell(47, 15, 7, 8.5, '#d42c33', 1.4).ell(45, 12, 2, 2.6, '#ff9c92', 0)


# --- Patos --------------------------------------------------------------------


def duck(k=0.86, x=32, y=37, behind=None):
    """El pato y una función que pasa de sus coordenadas originales a las del lienzo.

    En el original la cabeza va de x=12 a x=39, con el centro en 25.5, la coronilla en y=4 y el ojo en (24, 17).
    """
    a = behind or Art()
    at = lambda *pts: [(x + (u - 32) * k, y + (v - 32) * k) for u, v in pts]
    return a.spr('duck', x, y, k).pix(*at((24, 17))[0], '## ##', {}, ink=False), at


@new('duck-wise', 26)
def _():
    a, at = duck(0.86, 32, 39)
    (x, y), (ex, ey) = at((25.5, 2), (24, 17))
    a.pix(x, y, '.....bbb..... ..bbblllbbb.. bbblllllllbbb ..dbbbbbbd.y. ..dddddddd.y. ..........yyy',
          {'b': '#40609c', 'l': '#6c98c8', 'd': '#28396c', 'y': '#f2cd50'})
    return a.pix(ex, ey, ['.yyy.', 'ywwwy', 'yw#wy', 'ywwwy', '.yyy.'], {'y': '#a06c1c', 'w': '#fbf6e4'}, ink=False)


@new('duck-detective', 52)
def _():
    a, at = duck(0.8, 34, 43)
    (x, y), = at((25.5, 0))
    # Gorra de cazador: copa a cuadros, viseras a ambos lados y lazo arriba.
    a.pix(x, y, '...rr.rr... ....rkr.... ...hhhhh... ..hmhmhmh.. ..mhmhmhm.. ddddddddddd dd.......dd',
          {'h': '#d2a878', 'm': '#aa784a', 'd': '#7e5030', 'r': '#d8453a', 'k': '#a92328'})
    return a.spr('magnifier', 14, 50, 0.5, flip=True)


@new('duck-sonic', 254)
def _():
    fire = Art().flame(32, 32, 1.25).sprite()
    a, at = duck(0.84, 27, 37, Art().spr(fire, 53, 46, 0.8, -90))
    (x, y), = at((25, 8))
    a.pix(x, y, '...rrwwrr.. .rrrrwwrrr. .lrrrwwrrrd bbbbbbbrrrd bwbbbbbrrrd .bbbbb.rrd.',
          {'r': '#d8453a', 'l': '#f28a70', 'd': '#a92328', 'w': '#fbf6e4', 'b': '#6c98c8'})
    for yy, w in ((22, 5), (30, 4), (60, 7)):
        a.pix(62 - w, yy, ['c' * w], {'c': '#b0d4ea'})
    return a


@new('duck-sleepy', 258)
def _():
    a, at = duck(0.86, 32, 39)
    (x, y), (ex, ey) = at((31, 1), (24, 17))
    a.pix(ex, ey, ['yyyy', 'yyyy', '#yy#', '.##.'], {'y': '#f2cd50'}, ink=False)
    a.pix(x, y, '...lllll..... ..lbbybbbb... .lbbbbbbybb.. .bbybbbbb.bbd wwwwwwwww..bd wwwwwwwww..ww',
          {'l': '#6c98c8', 'b': '#40609c', 'd': '#28396c', 'w': '#fbf6e4', 'y': '#f2cd50'})
    return a.zed(56, 8)


# --- Dinero ---------------------------------------------------------------------


@new('bribe', 91)
def _():
    a = Art()
    for d in (8, 4, 0):
        a.poly([(6, 26 + d), (44, 14 + d), (58, 32 + d), (20, 46 + d)], mix('#63b567', '#1d4d2a', d / 14))
    a.poly([(11, 27), (42, 17), (53, 31), (22, 41)], '#a9dba0', 0, 0.1).ell(32, 29, 7, 6, '#4f9d55', 0)
    a.line([(34.5, 26), (30, 26), (30, 29), (34, 29.5), (34, 32.5), (29.5, 32.5)], '#eaffe0', 1.6).line([(32, 24), (32, 34)], '#eaffe0', 1.3)
    return a.poly([(23, 20.5), (29, 18.6), (43, 37), (43, 45), (37, 47), (37, 39)], '#f0d9a0', 0.8)


@new('bag-bottomless', 106)
def _():
    return Art().spr(ramp('moneybag', PURPLE)).spr('blackhole', 32, 41, 0.6)


@new('bag-light', 224)
def _():
    return Art().spr('angelwings', 32, 30, 1.0).spr('moneybag', 32, 34, 0.72, edge=True)


@new('bag-full', 259)
def _():
    a = Art().spr(ramp('moneybag', RED), 32, 29, 0.92)
    for x, y in ((12, 53), (52, 53), (24, 56), (40, 56)):
        a.spr('coin', x, y, 0.36, edge=True)
    return a


@new('dagger-greedy', 33)
def _():
    return Art().spr(ramp('dagger', GOLD)).spr('coin', 14, 16, 0.42, edge=True).spr('ruby', 50, 49, 0.36, edge=True)


# --- Relojes ----------------------------------------------------------------------


@new('watch-swiss', 136)
def _():
    a = Art().spr(ramp('pocketwatch', STEEL)).ell(32, 38, 15, 15, '#d5202b', 0.8)
    return a.plus(32, 38, 1.7, '#ffffff', 0)


@new('alarm-clock', 264)
def _():
    a = Art().line([(18, 52), (13, 60)], '#5a6272', 4, 1).line([(46, 52), (51, 60)], '#5a6272', 4, 1)
    a.ell(17, 14, 9, 7, '#e8b52f').ell(47, 14, 9, 7, '#e8b52f').line([(32, 14), (32, 6)], '#5a6272', 3, 1).rect(27, 3, 37, 7, '#5a6272', 1)
    a.ell(32, 36, 22, 22, '#2fa3a0').ell(32, 36, 16.5, 16.5, '#fdf8ea', 0.8, 0.1)
    for i in range(12):
        t = np.radians(i * 30)
        a.ell(32 + 13.5 * np.cos(t), 36 + 13.5 * np.sin(t), 1, 1, '#2b2233', 0)
    return a.line([(32, 36), (32, 26)], '#2b2233', 2.2).line([(32, 36), (39, 40)], '#d8323a', 2.2)


@new('time-scepter', 172)
def _():
    a = Art().line([(12, 60), (34, 32)], '#7a49c4', 6, 1.4).line([(12, 60), (34, 32)], '#a97be8', 2)
    return a.spr('pocketwatch', 42, 21, 0.72, edge=True).spark(12, 14, 6).spark(58, 50, 5).ell(12, 59, 4, 4, '#ffd046')


# --- Vista --------------------------------------------------------------------------


@new('magnifier-blurry', 70)
def _():
    a = Art().spr(ramp('magnifier', BRONZE, grey(base('magnifier'), 0.35)))
    return a.ell(25, 24, 14, 14, '#dfe6ea', 0, 0.12, 235).cloud(22, 27, 0.55, '#ffffff', 0).cloud(31, 20, 0.4, '#c3ced6', 0)


new('magnifier-double', 154)(lambda: Art().spr(ramp('magnifier', RED, hue(base('magnifier'), 5, 45, 0.3)), 38, 34, 0.86, flip=True).spr('magnifier', 26, 34, 0.86, edge=True))


@new('magnifier-new', 285)
def _():
    i = base('magnifier')
    return Art().spr(ramp(ramp(i, GOLD, grey(i, 0.2)), BLUE, hue(i, 5, 45, 0.3)), flip=True).spark(12, 48, 8).spark(16, 12, 5)


@new('mirror-cloudy', 101)
def _():
    a = Art().spr(ramp('mirror', BRONZE)).ell(32, 23, 11, 14, '#aeb8b0', 0, 0.2)
    return a.cloud(30, 27, 0.55, '#dfe5e0', 0).cloud(35, 17, 0.42, '#c9d2ca', 0)


new('mirror-double', 160)(lambda: Art().spr(ramp('mirror', PURPLE), 42, 32, 0.9, -18).spr('mirror', 22, 32, 0.9, 18, edge=True))


recolor('mirror-exact', 215, 'mirror', GOLD, lambda i: grey(i, 0.5), lambda a: a.ell(48, 48, 12, 12, '#2fae63').line([(42, 48), (47, 53), (55, 43)], '#ffffff', 3.4, 0, 0))


@new('glasses-spy', 134)
def _():
    a = Art().line([(6, 25), (3, 34)], '#1b1b25', 3, 0.8).line([(58, 25), (61, 34)], '#1b1b25', 3, 0.8)
    a.rect(4, 20, 60, 26, '#22232f', 2).poly([(6, 24), (30, 24), (28, 38), (21, 43), (12, 42), (7, 36)], '#22232f').poly([(34, 24), (58, 24), (57, 36), (52, 42), (43, 43), (36, 38)], '#22232f')
    return a.poly([(11, 27), (18, 27), (12, 36), (10, 33)], '#6fb4ff', 0).poly([(39, 27), (46, 27), (40, 36), (38, 33)], '#6fb4ff', 0)


@new('glasses-reading', 149)
def _():
    a = Art().line([(4, 32), (2, 24)], '#8a4f24', 3, 1).line([(60, 32), (62, 24)], '#8a4f24', 3, 1)
    for x in (18, 46):
        a.ell(x, 34, 14, 14, '#a8642d').ell(x, 34, 10, 10, '#dff3fb', 0.8, 0.12).line([(x - 5, 38), (x + 3, 29)], '#ffffff', 2.4)
    return a.arc(32, 34, 5, 200, 340, '#a8642d', 3.4, 1)


recolor('monocle-green', 119, 'monocle', GREEN, None, lambda a: a.spark(44, 14, 5, '#f3ffd9'))


@new('eagle-lens', 150)
def _():
    a = Art().spr(ramp('monocle', BRONZE)).ell(26, 26, 15, 15, '#eb9a3c', 1)
    a.pix(26, 26, '.#. ### ### ### ### .#.', {}, ink=False).pix(19, 19, 'ww w.', {'w': '#fbf6e4'}, ink=False)
    return a.poly([(4, 13), (30, 5), (48, 17), (30, 15)], '#54321f')


@new('hawk-eye', 287)
def _():
    a = Art().poly([(2, 34), (16, 20), (34, 15), (52, 21), (62, 34), (48, 46), (30, 49), (14, 45)], '#7a4a24')
    a.poly([(7, 34), (18, 25), (33, 21), (48, 25), (57, 34), (46, 42), (31, 44), (17, 41)], '#fff5d6', 0.8)
    a.ell(33, 32.5, 11, 11, '#f7a51c', 1).ell(33, 32.5, 5, 5, '#17121c', 0).ell(29, 28, 2.4, 2.4, '#ffffff', 0)
    return a.poly([(2, 28), (14, 12), (38, 7), (60, 20), (40, 17), (20, 20)], '#5a3216')


@new('eye-frozen', 32)
def _():
    a = Art().spr('icecube').spr('eyeball', 33, 34, 0.6)
    return a.pix(18, 20, 'w. ww .w', {'w': '#fbf6e4'}, ink=False).pix(50, 46, 'w. ww .w', {'w': '#fbf6e4'}, ink=False)


recolor('eye-glass', 99, 'eyeball', BLUE, None, lambda a: a.spark(16, 14, 7, '#ffffff'))


@new('eye-dizzy', 280)
def _():
    return Art().spr(ramp('eyeball', GREEN)).ell(28, 28, 15, 15, '#fbfff0', 0.6, 0.1).spiral(28, 28, 13, '#2c7a2f', 2.6, 2.6)


@new('kaleidoscope', 94)
def _():
    a = Art()
    for i, c in enumerate(['#7a3fc4', '#e2408c', '#f59a23', '#2fb39c']):
        p, q = 10 + i * 9, 54 - i * 9
        a.poly([(p - 6, q - 6), (p + 5, q - 17), (p + 17, q - 5), (p + 6, q + 6)], c)
    a.ell(48, 16, 12, 12, '#ffd046').ell(48, 16, 8.5, 8.5, '#1d2350', 0.6)
    for i, c in enumerate(['#ff5a8a', '#59d6ff', '#ffe45c', '#7df08a', '#c792ff', '#ff9d4a']):
        t = np.radians(i * 60)
        a.poly([(48, 16), (48 + 8 * np.cos(t), 16 + 8 * np.sin(t)), (48 + 8 * np.cos(t + 0.8), 16 + 8 * np.sin(t + 0.8))], c, 0, 0.1)
    return a


@new('kaleidoscope-odd', 98)
def _():
    a = Art().ell(32, 32, 29, 29, '#2a1d52', 1.2, 0.12)
    for ring, (r, cs) in enumerate([(27, ['#ff4d7d', '#ffb02e']), (19, ['#37c8f0', '#7a4ae0']), (11, ['#fff07a', '#35cf83'])]):
        a.star(32, 32, r, cs[0], 0.8, 8, 0.55, -90).star(32, 32, r * 0.72, cs[1], 0, 8, 0.6, -67.5)
    return a.ell(32, 32, 3.4, 3.4, '#ffffff', 0.8)


@new('crosshair', 141)
def _():
    a = Art().ell(32, 32, 27, 27, '#3b4150').ell(32, 32, 21.5, 21.5, '#bfe9f5', 0.8, 0.18)
    for p in ([(32, 6), (32, 25)], [(32, 39), (32, 58)], [(6, 32), (25, 32)], [(39, 32), (58, 32)]):
        a.line(p, '#1d2029', 2.2)
    return a.ell(32, 32, 2.6, 2.6, '#e02a35', 0)


@new('total-control', 221)
def _():
    a = Art().poly([(8, 44), (56, 44), (60, 58), (4, 58)], '#3a3f58').rect(6, 42, 58, 48, '#4d5474', 2)
    a.line([(28, 43), (34, 19)], '#aab3c4', 5, 1.2).ell(35, 14, 9.5, 9.5, '#e0303a').ell(32, 11, 2.8, 2.8, '#ffc2bb', 0)
    return a.ell(47, 43, 5, 3, '#ffd046').ell(14, 43, 4, 2.6, '#35d06a')


@new('orb-total', 111)
def _():
    i = base('crystalball')
    a = Art().spr(ramp(ramp(i, GOLD, hue(i, 220, 330, 0.12)), PURPLE, hue(i, 5, 60, 0.2)))
    return a.pix(32, 26, '...www... .wwwwwww. www###www ww#####ww www###www .wwwwwww. ...www...', {'w': '#fbf6e4'}, ink=False)


recolor('orb-blue', 214, 'crystalball', BLUE, lambda i: hue(i, 220, 330, 0.12), lambda a: a.spiral(31, 26, 12, '#d8f4ff', 1.8, 1.8))

# --- Azar ------------------------------------------------------------------------------


@new('dice-d6', 301)
def _():
    # Homenaje al D6 de The Binding of Isaac: carmesí, ladeado, puntos negros y contorno doble. Dibujo propio.
    return Art().pix(32, 32, [
        '......#######.......',
        '....###tttt######...',
        '...##ttt#ttttttt##..',
        '..##tttttttt#tte##..',
        '.##t#ttttttttteer##.',
        '##ttttttt#tteerrr##.',
        '##eettttttteerrrr##.',
        '##hheeetteerr#rrrr##',
        '##hllllheerrrrrrrr##',
        '.##l#lllerrrrrrrrr##',
        '.##lllllerrrrr#rr##.',
        '..##llll#errrrrrr##.',
        '..##l#lllerrrrrr##..',
        '..##lllllerr#rr##...',
        '...##lllllerrr##....',
        '...##ll#llerr##.....',
        '....##llllere##.....',
        '.....####le###......',
        '........####........',
    ], {'t': '#701520', 'r': '#701520', 'e': '#3d0d15', 'l': '#a92328', 'h': '#d8453a'}, ink=False)


@new('eightball-gold', 209)
def _():
    return Art().spr(ramp('eightball', GOLD, gain=1.7)).pix(31, 28, EIGHT, {'w': '#fbf6e4', 'k': '#2a2530'}, ink=False)


def card(a, x, y, rot, face, k=1.0):
    c = Art().rect(12, 4, 52, 60, face, 4)
    return a.spr(c.sprite(), x, y, k, rot, edge=False)


def heart_pip(a, x, y, k, c='#d8232f'):
    return a.ell(x - 3.6 * k, y - 2 * k, 4.2 * k, 4.2 * k, c, 0, 0.05).ell(x + 3.6 * k, y - 2 * k, 4.2 * k, 4.2 * k, c, 0, 0.05).poly([(x - 7.3 * k, y), (x + 7.3 * k, y), (x, y + 9 * k)], c, 0, 0.05)


@new('ace-sleeve', 243)
def _():
    a = Art()
    heart_pip(card(a, 38, 22, -14, '#fffdf6', 0.72), 38, 21, 1.1)
    a.poly([(2, 44), (30, 24), (46, 46), (22, 63), (2, 63)], '#2b3152').poly([(27, 22), (33, 18), (51, 43), (45, 48)], '#f2f5ff')
    return a.ell(24, 47, 2.4, 2.4, '#ffd046', 0.8).ell(18, 51, 2.4, 2.4, '#ffd046', 0.8)


@new('card-gold', 186)
def _():
    a = card(Art(), 32, 32, 0, '#e9b02c').rect(16, 8, 48, 56, '#ffdf77', 2, 0.8)
    return a.spr('crown', 32, 32, 0.52).star(21, 14, 3.5, '#a86a10', 0).star(43, 50, 3.5, '#a86a10', 0)


@new('card-marked', 219)
def _():
    a = Art().spr('acecard', 30, 32, 0.98, 8)
    return a.line([(38, 38), (56, 56)], '#e0212c', 4.6, 1.2).line([(56, 38), (38, 56)], '#e0212c', 4.6, 1.2)


@new('ouija', 165)
def _():
    a = Art().rect(3, 9, 61, 55, '#7e5030', 3).rect(7, 13, 57, 51, '#d2a878', 0, 0, 0)
    k = {'k': '#54321f'}
    a.pix(15, 19, 'k.k .k. k.k', k, ink=False).pix(49, 19, '.kk k.. .kk', k, ink=False)
    a.pix(32, 23, '.k.k.k. k.....k', k, ink=False).pix(32, 47, 'kk.....kk', k, ink=False)
    return a.pix(32, 37, '...w... ..www.. .wwpww. .wpcpw. wwwpwww ww...ww', {'w': '#fbf6e4', 'p': '#9c78bc', 'c': '#452660'})


# --- Vida y pociones ---------------------------------------------------------------------


@new('bandaids', 217)
def _():
    a = Art()
    for rot in (45, -45):
        p = Art().rect(4, 22, 60, 42, '#e9b98c', 9).rect(22, 22.6, 42, 41.4, '#f8ddc0', 0, 0)
        for u in (27, 32, 37):
            for v in (28, 36):
                p.ell(u, v, 1, 1, '#b07a4c', 0)
        a.spr(p.sprite(), rot=rot)
    return a


@new('defibrillator', 157)
def _():
    a = Art().arc(32, 14, 10, 180, 360, '#4a5162', 4, 1).rect(6, 14, 58, 56, '#e8b52a', 5).rect(12, 20, 52, 50, '#2a2f40', 2)
    heart_pip(a, 32, 32, 1.9, '#ee3a45')
    return a.line([(13, 34), (24, 34), (28, 26), (33, 43), (37, 34), (51, 34)], '#eaffff', 2.2)


@new('heart-warm', 100)
def _():
    a = Art().spr(ramp('heart', ORANGE), 30, 34, 0.94)
    for x in (18, 31, 44):
        a.pix(x, 8, '.G G. G. .G .G', {'G': '#a8a6ae'})
    return a


@new('potion-bitter', 190)
def _():
    a = Art().rect(26, 5, 38, 13, '#a5713c', 1).rect(24, 12, 40, 18, '#cfe0d8', 1)
    a.rect(16, 18, 48, 60, '#cfe0d8', 6).rect(19, 28, 45, 57, '#8a7a1e', 4, 0.4)
    for x, y, r in ((26, 36, 2.6), (37, 33, 1.8), (32, 46, 3), (40, 48, 1.8)):
        a.ell(x, y, r, r, '#d8cf5a', 0)
    return a.line([(21, 23), (21, 50)], '#ffffff', 1.8)


@new('potion-seer', 247)
def _():
    return Art().spr(ramp('manapotion', PURPLE, hue(base('manapotion'), 180, 260, 0.2))).ell(32, 42, 11, 7, '#fff7e6', 0.8, 0.08).ell(32, 42, 5, 5, '#2fb39c', 0).ell(32, 42, 2.2, 2.8, '#17121c', 0)


recolor('capsule-sleepy', 265, 'pill', BLUE, None, lambda a: a.zed(54, 9))


@new('paw-healing', 233)
def _():
    return Art().spr(ramp('rabbitfoot', PINK)).ell(48, 47, 11, 11, '#ffffff', 1.2, 0.1).plus(48, 47, 1.2, '#e02a35', 0)


@new('dart-sleepy', 252)
def _():
    a = Art().line([(6, 58), (24, 40)], '#cfd8e0', 2.6, 1).line([(22, 42), (42, 22)], '#4a7fd8', 9, 1.2).line([(27, 37), (37, 27)], '#a6d8ff', 3)
    a.poly([(39, 20), (44, 6), (52, 5), (47, 17)], '#e0408c').poly([(44, 25), (58, 20), (59, 12), (47, 17)], '#e0408c')
    return a.zed(12, 13)


# --- Alarmas y sonido --------------------------------------------------------------------------


def waves(a, x, y, c, *_):
    """Ondas de sonido que salen hacia arriba a la derecha."""
    k = {'c': c}
    return a.pix(x + 2, y - 8, 'c c c', k).pix(x + 11, y - 5, '..c .c. c..', k).pix(x + 15, y + 5, ['ccc'], k)


new('whistle-shrill', 290)(lambda: waves(Art().spr(ramp('whistle', RED), 26, 38, 0.85), 38, 22, '#ffd046', (-75, 5)))


@new('bell-alert', 205)
def _():
    a = Art().rect(12, 46, 52, 58, '#3a3f58', 3).poly([(16, 46), (18, 26), (24, 18), (40, 18), (46, 26), (48, 46)], '#e02a35').poly([(22, 42), (24, 27), (29, 23), (30, 42)], '#ff9c8e', 0)
    for p in ([(32, 11), (32, 3)], [(16, 16), (10, 10)], [(48, 16), (54, 10)], [(9, 30), (2, 29)], [(55, 30), (62, 29)]):
        a.line(p, '#ffd046', 3, 0.9)
    return a


@new('jingle-bell', 270)
def _():
    a = Art().arc(32, 11, 5, 0, 360, '#d8323a', 3.4, 1).ell(32, 36, 23, 23, '#efb62c').rect(10, 32, 54, 37, '#b87a12', 2, 0.6)
    return a.line([(32, 43), (32, 56)], '#2a1504', 3.4).ell(24, 44, 3.4, 3.4, '#2a1504', 0).ell(40, 44, 3.4, 3.4, '#2a1504', 0).ell(23, 22, 4, 3, '#fff3b8', 0)


@new('trumpet', 203)
def _():
    a = Art().line([(6, 27), (46, 27)], '#e8ae2a', 5, 1.2).poly([(40, 27), (52, 13), (60, 9), (60, 47), (52, 41), (40, 31)], '#efb62c').ell(60, 28, 3, 19, '#a86a10', 1)
    a.line([(20, 29), (17, 36), (20, 43), (38, 43), (42, 36), (39, 29)], '#e8ae2a', 4.4, 1.1)
    for x in (24, 30, 36):
        a.rect(x - 2, 18, x + 2, 42, '#ffd977', 1, 1).ell(x, 17, 2.8, 2, '#fff6d6', 0.9)
    return a.rect(2, 23, 7, 31, '#cfd8e0', 1)


@new('walkie-talkie', 196)
def _():
    a = Art().line([(24, 20), (24, 4)], '#23262f', 4, 1).rect(18, 16, 48, 61, '#5c6b3a', 4).rect(23, 21, 43, 31, '#a8e07a', 1, 0.8)
    a.line([(26, 26), (31, 26)], '#23421c', 2).rect(14, 28, 18, 40, '#e07a1c', 1)
    for y in (38, 43, 48, 53):
        a.line([(25, y), (41, y)], '#23281a', 2)
    return waves(a, 44, 12, '#ffd046', (-60, 30), 2)


# --- Trampas y armas ------------------------------------------------------------------------------


@new('dagger-poison', 104)
def _():
    i = base('dagger')
    return Art().spr(ramp(i, GREEN, grey(i, 0.3))).drop(16, 30, 1.2).drop(26, 45, 0.8).ell(17, 55, 8, 3, '#5bd14a')


recolor('sword-gold', 85, 'sword', GOLD, None, lambda a: a.spark(15, 17, 7))
new('sword-short', 89)(lambda: Art().poly([(28, 34), (16, 22), (12, 8), (26, 12), (38, 24)], '#dfe6ee').line([(16, 12), (32, 28)], '#8d98a6', 2).line([(24, 42), (44, 22)], '#d8921a', 5.5, 1.2).line([(37, 35), (49, 47)], '#7a3b1c', 6.5, 1.2).ell(52, 50, 5, 5, '#d8921a'))
recolor('axe-gold', 61, 'axe', GOLD, lambda i: grey(i, 0.3), lambda a: a.spark(12, 14, 6))
recolor('axe-old', 297, 'axe', RUST, None, lambda a: a.crack([(22, 14), (25, 22), (21, 27)], w=1.8))
recolor('mace-old', 281, 'mace', RUST)


@new('claw-phoenix', 207)
def _():
    a = Art().flame(17, 22, 1.15).flame(46, 20, 1.3)
    return a.spr(ramp('gauntlet', RED), 32, 35, 0.92, edge=True).spark(12, 50, 5)


@new('smoke-ball', 284)
def _():
    a = Art().cloud(32, 32, 1.65, '#9c78bc')
    return a.pix(33, 33, '.kkkkk. k.....k k.kkk.k k.k.k.k k...k.k .kkk.k.', {'k': '#452660'}, ink=False)


pair('boomerang-double', 163, 'boomerang', TEAL, 0.8)


@new('boomerang-dizzy', 62)
def _():
    a = Art().arc(32, 32, 27, 100, 170, '#ffd046', 2.6, 0.9).arc(32, 32, 27, 280, 350, '#ffd046', 2.6, 0.9)
    return a.spr(ramp('boomerang', GREEN), 32, 33, 0.82, 40).star(12, 12, 6).star(52, 52, 6)


new('boomerang-eternal', 118)(lambda: Art().spr(ramp('boomerang', GOLD), 34, 38, 0.92).aureole(34, 5))


@new('boomerang-old', 276)
def _():
    a = Art().spr(ramp('boomerang', STONE), flip=True).crack([(26, 14), (29, 20), (25, 25)], w=1.8)
    p = Art().rect(12, 24, 52, 40, '#e9b98c', 7, 2).rect(26, 25, 38, 39, '#f8ddc0', 0, 0)
    return a.spr(p.sprite(), 23, 39, 0.5, 20)


recolor('boomerang-blue', 292, 'boomerang', BLUE)


@new('beast-bite', 193)
def _():
    a = Art().ell(32, 32, 29, 25, '#b51f33').ell(32, 33, 23, 18, '#3a0812', 0.6).ell(32, 45, 12, 6, '#ee6a86', 0.6)
    for x, h in ((14, 9), (21, 15), (28, 9), (36, 9), (43, 15), (50, 9)):
        a.poly([(x - 4, 15), (x + 4, 15), (x, 15 + h)], '#fffaf0', 0.7, 0.12).poly([(x - 4, 51), (x + 4, 51), (x, 51 - h * 0.75)], '#fffaf0', 0.7, 0.12)
    return a


recolor('tooth-iron', 226, 'tooth', LEAD, None, lambda a: a.ell(20, 17, 2.2, 2.2, '#cfd8e0', 0.8).ell(44, 17, 2.2, 2.2, '#cfd8e0', 0.8).spark(50, 48, 6))
recolor('scorpion-black', 73, 'scorpion', ['#17121f', '#2a2530', '#4a4552', '#76727e', '#a8a6ae'], None, lambda a: a.pix(18, 40, 'r.r', {'r': '#d8453a'}, ink=False))


@new('snake-silent', 170)
def _():
    a = Art().spr(ramp('snake', PURPLE), 28, 36, 0.9)
    a.pix(20, 18, '#', {}, ink=False)
    return a.pix(52, 13, 'r...r .r.r. ..r.. .r.r. r...r', {'r': '#d8453a'})


# --- Hierro y herramientas ----------------------------------------------------------------------------


@new('helmet-guard', 137)
def _():
    a = Art().blob([(27, 12), (30, 4), (40, 1), (52, 5), (60, 16), (61, 31), (56, 42), (54, 30), (49, 33), (48, 22), (42, 24), (39, 15)], '#d8323a')
    for q in ([(34, 7), (46, 10), (52, 24)], [(36, 11), (43, 15), (46, 23)], [(48, 8), (56, 18), (57, 32)]):
        a.line(smooth(q)[:17], '#8e1620', 1.3, 0, 0)
    return a.spr(ramp('helmet', BRONZE), 28, 36, 0.88)

recolor('anchor-rusty', 34, 'anchor', RUST, None, lambda a: a.line(smooth([(14, 20), (19, 27), (13, 33), (18, 41), (13, 33), (19, 27)])[:25], '#5aa85a', 3, 0.9).ell(46, 46, 2.4, 2.4, '#5b2a12', 0))


@new('handbrake', 131)
def _():
    a = Art().poly([(8, 46), (44, 46), (50, 59), (4, 59)], '#3a3f4e').line([(20, 47), (46, 16)], '#aab3c4', 6, 1.2)
    a.line([(35, 29), (50, 11)], '#23262f', 11, 1.4).line([(36, 26), (47, 13)], '#565d70', 2.6).ell(53, 7, 3.6, 3.6, '#e02a35')
    return a.ell(20, 48, 4.6, 4.6, '#cfd8e0').line([(28, 53), (42, 53)], '#e02a35', 2.6)


@new('speed-sign', 76)
def _():
    a = Art().rect(29.5, 40, 34.5, 62, '#8d98a6', 1).ell(32, 25, 23, 23, '#e02a35').ell(32, 25, 17, 17, '#ffffff', 0.5, 0.06)
    a.line([(29, 18), (22, 18), (22, 24), (27, 24), (29, 27), (27, 31.5), (21.5, 31.5)], '#1b1620', 3)
    return a.ell(38, 25, 5.6, 8, '#1b1620', 0, 0).ell(38, 25, 2.6, 5, '#ffffff', 0, 0)


@new('ball-chain', 117)
def _():
    a = Art().spr(ramp('cannonball', LEAD), 23, 40, 0.8)
    for i, (x, y) in enumerate(((39, 26), (45, 20), (51, 14))):
        a.arc(x, y, 4.4, 0, 360, '#aab3c4', 2.4, 0.9, 3.4)
    return a.arc(55, 9, 6, 30, 330, '#cfd8e0', 4, 1)


recolor('anvil-old', 275, 'anvil', RUST, None, lambda a: a.crack([(34, 16), (31, 23), (36, 28)], w=2))


@new('kettlebell', 230)
def _():
    a = Art().arc(32, 20, 12, 160, 380, '#4a4f5c', 7, 1.2, 13).ell(32, 42, 21, 19, '#3a3e4a')
    return kg(a, 32, 44, 1.05)


recolor('horseshoe-gold', 93, 'horseshoe', GOLD, None, lambda a: a.spark(12, 14, 7))
recolor('horseshoe-rusty', 208, 'horseshoe', RUST, None, lambda a: a.crack([(10, 30), (17, 33), (15, 38)], w=1.8))


recolor('key-silver', 192, 'key', STEEL, None, lambda a: a.spark(14, 14, 6, '#ffffff'))
recolor('key-ancient', 87, 'brasskey', ['#0b1f1a', '#245a4c', '#4f9a80', '#9ad0b0', '#e6fae6'])


@new('padlock-secure', 179)
def _():
    a = Art().spr(ramp('padlock', BLUE)).ell(32, 42, 10, 10, '#eaf6ff', 0.8)
    return a.line([(27, 42), (31, 46), (38, 37)], '#1f9a4c', 3.4)


@new('toll-barrier', 251)
def _():
    a = Art().rect(6, 26, 18, 60, '#76727e', 0).rect(50, 38, 57, 60, '#76727e', 0).ell(12, 22, 5, 5, '#d8453a')
    a.pix(33, 36, 'rrrwwwrrrwwwrrrwwwrrr rrwwwrrrwwwrrrwwwrrrw rwwwrrrwwwrrrwwwrrrww', {'r': '#d8453a', 'w': '#fbf6e4'})
    return a.pix(40, 16, '.rrrrr. rrrrrrr rwwwwwr rwwwwwr rrrrrrr .rrrrr.', {'r': '#a92328', 'w': '#fbf6e4'})


@new('clothespin', 256)
def _():
    p = Art().poly([(33, 3), (42, 3), (41, 26), (46, 61), (37, 61), (33, 30)], '#d19a55').poly([(31, 3), (22, 3), (23, 26), (18, 61), (27, 61), (31, 30)], '#eec288')
    p.ell(32, 24, 7, 7, '#aab3c4').ell(32, 24, 3, 3, '#4a525f', 0).line([(20, 32), (26, 25)], '#8d98a6', 3, 0.9).line([(44, 32), (38, 25)], '#8d98a6', 3, 0.9)
    return Art().spr(p.sprite(), rot=-38)


@new('lasso', 250)
def _():
    a = Art().line(smooth([(41, 30), (50, 38), (44, 47), (50, 57), (61, 55), (50, 57), (44, 47), (50, 38)])[:33], '#c98f45', 5, 1.2, 0.3)
    a.arc(26, 22, 20, 0, 360, '#c98f45', 5.4, 1.2, 14)
    for i in range(26):
        t = np.radians(i * 360 / 26)
        x, y = 26 + 20 * np.cos(t), 22 + 14 * np.sin(t)
        a.line([(x - 1.4, y + 1.5), (x + 1.4, y - 1.5)], '#7d4f1e', 1.1, 0, 0)
    return a.ell(41, 31, 5, 5, '#a9702f').line([(38, 29), (43, 34)], '#f0cd8c', 1.4, 0, 0)


@new('inkbottle-exact', 120)
def _():
    a = Art().spr(ramp('inkbottle', BLUE))
    return a.pix(31, 44, 'wwwwwwwww wwwwwwwcw wwwwwwccw wccwwccww wwccccwww wwwccwwww wwwwwwwww', {'w': '#fbf6e4', 'c': '#43733a'}, ink=False)


# --- Ropa y calzado -----------------------------------------------------------------------------------


recolor('boot-gold', 78, 'wingedboot', GOLD, None, lambda a: a.spark(14, 14, 7))


@new('boot-jet', 86)
def _():
    a = Art().flame(12, 50, 0.95).flame(24, 53, 0.7)
    return a.spr(ramp('wingedboot', RED, hue(base('wingedboot'), 10, 45, 0.3)), 36, 28, 0.86, 16)


@new('elevator', 143)
def _():
    a = Art().rect(7, 3, 57, 61, '#76727e', 0).rect(13, 15, 51, 57, '#dad9dc', 0, 1, 0)
    a.pix(32, 37, ['#'] * 16, {}, ink=False).pix(32, 9, '.y. yyy', {'y': '#eb9a3c'})
    up = '.g. ggg .g. .g.'
    return a.pix(22, 36, up, {'g': '#74a04c'}).pix(42, 36, up, {'g': '#74a04c'})


@new('boot-luck', 183)
def _():
    return Art().spr(ramp('wingedboot', GREEN, hue(base('wingedboot'), 10, 45, 0.3))).spr('clover', 17, 19, 0.5, edge=True)


@new('boot-heavy', 188)
def _():
    a = Art().poly([(18, 8), (42, 8)] + smooth([(41, 28), (46, 35), (56, 38), (61, 45), (60, 52), (40, 52), (16, 52), (17, 30), (18, 9), (30, 9), (41, 9)])[:33] + [(15, 52)], '#6a7284')
    a.rect(14, 4, 45, 13, '#99a3b4', 3).rect(12, 49, 62, 60, '#3a3e4c', 3).rect(46, 38, 61, 49, '#a9b3c2', 4, 0.8)
    for y in (20, 28, 36):
        a.line([(24, y), (36, y + 1)], '#2a2d38', 2, 0.6).ell(23, y, 1.8, 1.8, '#ffd046', 0.6).ell(37, y + 1, 1.8, 1.8, '#ffd046', 0.6)
    return a


@new('sock-sweaty', 291)
def _():
    a = Art().spr(ramp('sock', ['#28260a', '#7a7420', '#bdb648', '#e8e494', '#fdfce0']), 30, 34, 0.9)
    for x, y in ((9, 22), (54, 20), (56, 44)):
        a.pix(x, y, '.s. .s. sss sSS .S.', {'s': '#b0d4ea', 'S': '#6c98c8'})
    return a


recolor('medal-lead', 212, 'medal', LEAD, lambda i: hue(i, 25, 65, 0.25), lambda a: a.ell(33, 44, 8, 8, '#6d7484', 0.6).line([(29, 44), (37, 44)], '#23262f', 2.2))


@new('bullseye-gold', 56)
def _():
    return Art().spr(ramp('bullseye', GOLD, hue(base('bullseye'), 335, 25, 0.35))).line([(60, 6), (34, 29)], '#3a4a8c', 3, 1).poly([(53, 4), (62, 2), (61, 12), (55, 12)], '#d8323a')


# --- Cielo y hielo -----------------------------------------------------------------------------------------


@new('ice-eternal', 153)
def _():
    a = Art()
    for p, c in (([(12, 56), (6, 34), (14, 22), (22, 34), (22, 56)], '#6fbfe8'), ([(42, 56), (42, 30), (51, 16), (58, 32), (52, 56)], '#6fbfe8'), ([(20, 58), (20, 24), (32, 3), (44, 24), (44, 58)], '#a9e4fa')):
        a.poly(p, c)
    a.poly([(24, 54), (24, 26), (32, 10), (31, 54)], '#e6fbff', 0).poly([(10, 34), (14, 28), (15, 52)], '#d0f2ff', 0).ell(32, 58, 26, 4, '#dff5ff')
    return a.aureole(32, -8)


@new('skull-cold', 110)
def _():
    return Art().spr(ramp('skull', ICE)).spr('snowflake', 49, 14, 0.46, edge=True)


@new('blood-cold', 308)
def _():
    return Art().drop(32, 38, 3.4, '#c41c2c', 1.4).ell(22, 40, 3, 7, '#ff8f86', 0).spr('snowflake', 34, 44, 0.46)


@new('bolt-double', 45)
def _():
    return Art().bolt(42, 26, 1.9, '#59b8ff').bolt(23, 37, 1.9)


@new('storm', 223)
def _():
    a = Art().bolt(24, 48, 1.15).bolt(43, 47, 1.0)
    return a.cloud(32, 22, 1.55, '#6b7390').ell(26, 14, 7, 4, '#a3abc6', 0)


@new('vortex-slow', 241)
def _():
    return Art().spr(ramp('blackhole', TEAL)).spr('turtleshell', 32, 32, 0.45, edge=True)


@new('star-gold', 240)
def _():
    return Art().star(31, 35, 29, '#ffc62e', 1.6, 5, 0.52).ell(24, 27, 3.4, 2.4, '#fffbe0', 0, 0).spark(54, 11, 7)


recolor('moon-silver', 268, 'moon', STEEL, None, lambda a: a.spark(46, 20, 7, '#ffffff').spark(54, 40, 4, '#ffffff'))

# --- Alas, plumas y animales ---------------------------------------------------------------------------------


recolor('wings-stone', 116, 'angelwings', STONE, None, lambda a: a.crack([(14, 22), (19, 28), (16, 34)], w=1.6).crack([(48, 20), (45, 28), (50, 33)], w=1.6))


def rook(a, x=32, y=32, k=1.0, c='#dfe6ee', alpha=255):
    P = lambda pts: [(x + u * k, y + v * k) for u, v in pts]
    a.poly(P([(-16, -24), (-8, -24), (-8, -19), (-4, -19), (-4, -24), (4, -24), (4, -19), (8, -19), (8, -24), (16, -24), (16, -12), (10, -7), (12, 14), (-12, 14), (-10, -7), (-16, -12)]), c, 1.2, 0.35, alpha)
    return a.poly(P([(-17, 14), (17, 14), (20, 25), (-20, 25)]), c, 1.2, 0.35, alpha)


@new('rook-ghost', 191)
def _():
    a = Art().ell(32, 34, 28, 28, '#8fe8ff', 0, 0.05, 70)
    P = [(16, 8), (24, 8), (24, 13), (28, 13), (28, 8), (36, 8), (36, 13), (40, 13), (40, 8), (48, 8), (48, 20), (43, 25), (46, 58), (40, 52), (35, 59), (30, 52), (24, 59), (18, 55), (21, 25), (16, 20)]
    return a.poly(P, '#d8f4ff').ell(27, 32, 3, 4.4, '#1d2f55', 0).ell(38, 32, 3, 4.4, '#1d2f55', 0).ell(32.5, 41, 3, 4, '#1d2f55', 0)


@new('feather-rook', 242)
def _():
    return rook(Art().spr(ramp('phoenixfeather', BLUE), 34, 28, 0.95), 18, 45, 0.58)


@new('phoenix-gold', 253)
def _():
    a = Art().flame(14, 48, 0.9, '#f0641c').flame(50, 48, 0.9, '#f0641c')
    a.poly([(30, 34), (4, 8), (6, 26), (12, 36), (28, 46)], '#f5a81c').poly([(34, 34), (60, 8), (58, 26), (52, 36), (36, 46)], '#f5a81c')
    for s in (-1, 1):
        a.line([(32 + s * 6, 36), (32 + s * 22, 20)], '#fff0a8', 1.8).line([(32 + s * 8, 41), (32 + s * 22, 30)], '#fff0a8', 1.8)
    a.poly([(26, 48), (32, 63), (38, 48)], '#e8481c').ell(32, 38, 8, 13, '#ffcf3f').ell(32, 20, 7, 7, '#ffcf3f')
    a.poly([(28, 14), (26, 4), (31, 10), (33, 2), (35, 10), (40, 5), (37, 15)], '#f0641c').poly([(29, 21), (35, 21), (32, 27)], '#7d4a0b', 0.6)
    return a.ell(28.6, 18.5, 1.5, 1.8, '#17121c', 0).ell(35.4, 18.5, 1.5, 1.8, '#17121c', 0)


@new('quill-goose', 204)
def _():
    a = Art().spr(ramp('quill', BLUE), 32, 28, 0.94, flip=True)
    return a.ell(44, 55, 12, 4, '#1b2a55', 0.6).ell(28, 58, 2.6, 1.8, '#1b2a55', 0.4).ell(57, 48, 1.8, 1.8, '#1b2a55', 0.4)


@new('plane-naughty', 262)
def _():
    return Art().spr(ramp('paperplane', RED), 32, 34, 0.95).horns(45, 17, 1.05, '#7a3fc4')


@new('rocket', 234)
def _():
    r = Art().flame(32, 55, 0.6).poly([(22, 36), (12, 50), (22, 48)], '#d8323a').poly([(42, 36), (52, 50), (42, 48)], '#d8323a')
    r.poly([(32, 3), (41, 14), (43, 28), (41, 48), (23, 48), (21, 28), (23, 14)], '#f2f5ff').poly([(32, 3), (39, 11.5), (41, 17), (23, 17), (25, 11.5)], '#d8323a', 0.4)
    r.ell(32, 27, 5.6, 5.6, '#5ac3ee', 1.2).rect(23, 40, 41, 43, '#c98f45', 0, 0.4).line([(26, 36), (30, 38)], '#8a93a6', 1.4)
    return Art().spr(r.sprite(), rot=-32)


@new('owl-angel', 229)
def _():
    return Art().spr(ramp('owl', WHITE), 32, 38, 0.88).pix(32, 28, 'yy.yy y#.#y ..o..', {'y': '#f2cd50', 'o': '#cf6a24'}, ink=False).spr('halo', 32, 8, 0.62)


recolor('owl-naughty', 260, 'owl', PURPLE, None, lambda a: a.horns(32, 13, 1.25).pix(32, 22, 'y...y yy.yy', {'y': '#f2cd50'}, ink=False))


@new('cat-jinx', 300)
def _():
    a = Art().spr(ramp('blackcat', PURPLE), 30, 35, 0.9)
    for x in (21, 39):
        a.line([(x - 4, 31), (x + 4, 39)], '#ffe45c', 2.8, 0.8).line([(x + 4, 31), (x - 4, 39)], '#ffe45c', 2.8, 0.8)
    return a.bolt(55, 14, 1.05)


@new('turtle-heavy', 220)
def _():
    a = Art().spr(ramp('turtleshell', LEAD), 32, 40, 0.94)
    a.arc(32, 12, 6, 180, 360, '#8d98a6', 3.4, 1).poly([(20, 13), (44, 13), (50, 33), (14, 33)], '#4a5062')
    return kg(a, 32, 23, 0.8)


# --- Joyas y magia -----------------------------------------------------------------------------------------


@new('crown-astral', 222)
def _():
    return Art().spr(ramp('crown', PURPLE, hue(base('crown'), 25, 65, 0.25))).star(32, 7, 6, '#fff3b0').spark(10, 12, 5, '#bfe9ff').spark(54, 12, 5, '#bfe9ff')


@new('gem-round', 144)
def _():
    o = [(32 + 25 * np.cos(np.radians(i * 45 + 22.5)), 32 + 25 * np.sin(np.radians(i * 45 + 22.5))) for i in range(8)]
    n = [(32 + 14 * np.cos(np.radians(i * 45 + 22.5)), 32 + 14 * np.sin(np.radians(i * 45 + 22.5))) for i in range(8)]
    a = Art().poly(o, '#c41c30')
    for i in range(8):
        j = (i + 1) % 8
        a.poly([o[i], o[j], n[j], n[i]], ['#7d0d1f', '#8e1226', '#c9283c', '#ff7a80', '#ffa9a6', '#f05560', '#c9283c', '#96142a'][i], 0, 0.08)
    return a.poly(n, '#e8384a', 0.5).poly([(23, 30), (30, 22), (36, 22), (25, 36)], '#ffd6d2', 0, 0.05)


@new('gem-blue', 293)
def _():
    a = Art().poly([(32, 3), (52, 18), (52, 44), (32, 61), (12, 44), (12, 18)], '#2456c8')
    a.poly([(32, 3), (52, 18), (42, 23), (32, 15)], '#7fb8ff', 0).poly([(32, 3), (12, 18), (22, 23), (32, 15)], '#c9e6ff', 0).poly([(12, 18), (22, 23), (22, 41), (12, 44)], '#5a96f5', 0)
    return a.poly([(52, 18), (42, 23), (42, 41), (52, 44)], '#1a3f9e', 0).poly([(32, 61), (22, 41), (42, 41)], '#12307d', 0).poly([(22, 23), (32, 15), (42, 23), (42, 41), (22, 41)], '#3f7fe8', 0).poly([(25, 37), (25, 25), (32, 19)], '#e2f3ff', 0)


@new('diamond-eternal', 248)
def _():
    return Art().spr(ramp('diamond', PINK), 32, 38, 0.94).aureole(32, 3)


@new('clover-gold', 289)
def _():
    return Art().spr(ramp('clover', GOLD)).spark(51, 13, 7)


# --- Papeles y ladrillos --------------------------------------------------------------------------------------


@new('ledger', 175)
def _():
    a = Art().poly([(14, 6), (50, 6), (54, 10), (54, 60), (14, 60)], '#f1e4c0').rect(9, 3, 48, 57, '#1f7a4a', 3).rect(9, 3, 16, 57, '#14552f', 2, 0.4)
    a.rect(21, 10, 43, 20, '#f7edd0', 1, 0.7).line([(25, 15), (39, 15)], '#4a3a20', 2)
    return a.spr('coin', 32, 38, 0.5, edge=True).rect(38, 52, 43, 63, '#d8323a', 0, 0.8)


@new('grimoire-open', 299)
def _():
    a = Art().poly([(2, 24), (32, 30), (62, 24), (62, 56), (32, 62), (2, 56)], '#5a2a7a')
    a.poly([(5, 20), (18, 19), (32, 26), (32, 58), (18, 52), (5, 53)], '#f7edd0').poly([(59, 20), (46, 19), (32, 26), (32, 58), (46, 52), (59, 53)], '#efe0b8')
    for y in (28, 34, 40, 46):
        a.line([(9, y - 1), (27, y + 4)], '#8a7a5c', 1.4)
    a.star(46, 38, 8, '#7a3fc4', 0)
    return a.spark(32, 10, 8).spark(16, 9, 5, '#c9a6ff').spark(49, 8, 5, '#c9a6ff')


@new('brick-alert', 146)
def _():
    a = Art().spr('brick', 31, 40, 0.92)
    return a.pix(43, 18, '....y.... ...yyy... ...y#y... ..yy#yy.. ..yyyyy.. .yyy#yyy. yyyyyyyyy', {'y': '#f2cd50', 'd': '#d8a22c'})


@new('brick-alive', 167)
def _():
    a = Art().line([(12, 44), (3, 34)], '#8a3a22', 3.4, 1).line([(52, 44), (61, 34)], '#8a3a22', 3.4, 1).line([(23, 50), (23, 61), (18, 61)], '#8a3a22', 3.4, 1).line([(41, 50), (41, 61), (46, 61)], '#8a3a22', 3.4, 1)
    a.poly([(8, 20), (16, 12), (60, 12), (53, 20)], '#e07a5a').rect(8, 20, 53, 51, '#c04a30', 2).poly([(53, 20), (60, 12), (60, 43), (53, 51)], '#8a2f1e')
    a.pix(21, 31, '.ww. wwww ww## ww## .ww.', {'w': '#fbf6e4'}).pix(41, 31, '.ww. wwww ##ww ##ww .ww.', {'w': '#fbf6e4'})
    return a.pix(31, 43, '#...# .###.', {}, ink=False)


@new('rock', 269)
def _():
    a = Art().poly([(4, 52), (8, 32), (20, 16), (38, 11), (54, 23), (61, 44), (56, 57), (12, 59)], '#8a8a90')
    a.poly([(20, 16), (38, 11), (44, 25), (28, 32), (12, 34)], '#c3c3c8', 0, 0.15).poly([(44, 25), (54, 23), (61, 44), (48, 46)], '#6b6b74', 0, 0.15)
    return a.crack([(28, 32), (34, 42), (30, 50)], '#4a4a52', 1.8).ell(16, 56, 6, 3, '#5aa84a', 0.8).ell(49, 56, 5, 2.6, '#5aa84a', 0.8)


@new('battery-extra', 195)
def _():
    return Art().spr(ramp('battery', BLUE), 26, 32, 0.98).ell(47, 45, 12, 12, '#35b56a').plus(47, 45, 1.25, '#ffffff', 0)


# Rasgos mínimos que se pierden al reducir los originales.
DETAILS = {
    'eightball': lambda a: a.pix(31, 28, EIGHT, {'w': '#fbf6e4', 'k': '#2a2530'}, ink=False),
    'duck': lambda a: a.pix(24, 17, 'w# ## ##', {'w': '#fbf6e4'}, ink=False),
    'crow': lambda a: a.pix(19, 15, 'e', {'e': '#fbf6e4'}, ink=False),
    'snake': lambda a: a.pix(22, 14, '#', {}, ink=False),
}


def build():
    names = BASE_NAMES + [n for n in list(NEW) + list(HAND) if n not in BASE_NAMES]
    rows = -(-len(names) // COLS)
    n = isaac.SIZE
    atlas = Image.new('RGBA', (COLS * n, rows * n))
    for i, name in enumerate(names):
        spot = (i % COLS * n, i // COLS * n)
        if name in HAND:
            g = HAND[name]()
            atlas.paste(isaac.to_image(g, g != -1), spot)
            continue
        art = framed((lambda: DETAILS.get(name, lambda a: a)(Art().spr(name))) if name in BASE_NAMES else NEW[name][1])
        atlas.paste(art.done(), spot)
    return names, rows, atlas


def save(atlas, path):
    """Con paleta ocupa menos de la mitad que en RGBA, sin perder nada mientras no pase de 256 colores."""
    colors = atlas.getcolors(256)
    if not colors:
        return atlas.save(path, optimize=True)
    palette = sorted(c for _, c in colors)
    place = {c: i for i, c in enumerate(palette)}
    indexed = Image.new('P', atlas.size)
    indexed.putdata([place[c] for c in atlas.getdata()])
    indexed.putpalette([v for c in palette for v in c[:3]])
    indexed.save(path, optimize=True, transparency=bytes(c[3] for c in palette))


if __name__ == '__main__':
    names, rows, atlas = build()
    save(atlas, ROOT / 'public' / 'items-atlas.png')
    lines = [names[i:i + 8] for i in range(0, len(names), 8)]
    body = '\n'.join('  ' + ', '.join(f"'{n}'" for n in row) + ',' for row in lines)
    (ROOT / 'src' / 'lib' / 'itemSprites.ts').write_text(
        '// Generado por scripts/build-sprites.py a la vez que public/items-atlas.png. No editar a mano.\n'
        f'export const ATLAS_COLS = {COLS}\nexport const ATLAS_ROWS = {rows}\n\n'
        f'export const ITEM_SPRITES = [\n{body}\n] as const\n\n'
        'export type SpriteName = (typeof ITEM_SPRITES)[number]\n', encoding='utf-8', newline='\n')
    print(len(names), 'dibujos')
