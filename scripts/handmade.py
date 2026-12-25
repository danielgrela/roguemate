"""Objetos dibujados píxel a píxel, sin pasar por la reducción de `pixel.py`.

Para formas que a 24 x 24 no sobreviven a un encogido: mecanismos, símbolos, caras y caracteres.
Cada letra es un color de la paleta; '#' es tinta y '.' es vacío. El contorno se añade solo.
"""
import numpy as np

import isaac

N = isaac.SIZE
_TONES = {
    'EeWw': ('hueso', 1), 'kHhGg': ('gris', 0), 'qRrp': ('rojo', 1), 'zOo': ('naranja', 1), 'AaYyl': ('amarillo', 0),
    'nBbN': ('marron', 1), 'dCcD': ('verde', 1), 'xTt': ('turquesa', 1), 'UuSs': ('azul', 1), 'mVvM': ('morado', 1), 'jIi': ('rosa', 1),
}
_RAMPS = list(isaac.RAMPS)
COLOR = {ch: _RAMPS.index(name) * 5 + first + i for chars, (name, first) in _TONES.items() for i, ch in enumerate(chars)}
COLOR['#'] = -2

HAND = {}


def grid(text, mirror=False, swap=None):
    """Convierte filas de letras en rejilla. Con `mirror` se da la mitad izquierda, columna central incluida."""
    rows = text.split()
    w = max(map(len, rows))
    rows = [r.ljust(w, '.') for r in rows]
    if mirror:
        rows = [r + r[-2::-1] for r in rows]
    if swap:
        rows = [r.translate(str.maketrans(*swap)) for r in rows]
    return np.array([[-1 if c == '.' else COLOR[c] for c in r] for r in rows])


def shade(g, side=1):
    """Oscurece un tono el borde derecho y el inferior: la luz viene de arriba a la izquierda."""
    h, w = g.shape
    out = g.copy()
    for y in range(h):
        for x in range(w):
            if g[y, x] < 0:
                continue
            right = x + side >= w or g[y, x + side] == -1
            below = y + 1 >= h or g[y + 1, x] == -1
            if (right or below) and g[y, x] % 5:
                out[y, x] = g[y, x] - 1
    return out


class Flat(np.ndarray):
    """Relieve sobre otra pieza: se pinta sin contorno propio."""

    def __new__(cls, g):
        return np.asarray(g).view(cls)


def stack(*layers):
    """Superpone (rejilla, x, y), separando cada pieza de la anterior con tinta, y centra el resultado."""
    big = np.full((N * 2, N * 2), -1)
    for g, x, y in layers:
        part = np.full_like(big, -1)
        part[y + 8:y + 8 + g.shape[0], x + 8:x + 8 + g.shape[1]] = np.asarray(g)
        if not isinstance(g, Flat):
            big[isaac.ring(part >= 0) & (part == -1) & (big != -1)] = -2
        big[part != -1] = part[part != -1]
    ys, xs = np.nonzero(big != -1)
    cut = big[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = cut.shape
    assert h <= N - 2 and w <= N - 2, (h, w)
    out = np.full((N, N), -1)
    y, x = (N - h) // 2, (N - w) // 2
    out[y:y + h, x:x + w] = cut
    return out


def disc(r, rim, fill, width=2):
    """Círculo con canto y luz arriba a la izquierda: monedas, fichas, esferas de reloj."""
    n = int(2 * r) + 1
    yy, xx = np.mgrid[0:n, 0:n] - (n - 1) / 2
    d = np.hypot(xx, yy)
    g = np.where(d <= r + 0.2, COLOR[fill], -1)
    edge = (d <= r + 0.2) & (d > r - width)
    lit = -(xx + yy) / (r * 1.42)
    g[edge] = COLOR[rim]
    g[edge & (lit > 0.45)] += COLOR[rim] % 5 < 4
    g[edge & (lit < -0.45)] -= COLOR[rim] % 5 > 0
    return g


def hand(name):
    def wrap(fn):
        HAND[name] = fn
        return fn
    return wrap


def simple(name, text, mirror=True, swap=None, shaded=True):
    def draw():
        g = grid(text, mirror, swap)
        return stack((shade(g) if shaded else g, 0, 0))
    HAND[name] = draw


SPARK = grid('.w. www .w.')
BOLT = grid('...yy ..yy. .yyy. yyyyy .YYy. .Yy.. .y...')
FLAME = '...o... ...oo.. ..ooo.. .oooooo ooyyooo oyylyoo oyllyyo .yllyo. ..yyy..'

# ---------- monedas, fichas y esferas ----------


def coin(name, rim, fill, glyph, r=10, extra=(), width=2, swap=None):
    g = grid(glyph, swap=swap)

    def draw():
        c = int(r)
        return stack((disc(r, rim, fill, width), 0, 0), *_flat(g, c, c), *extra)
    HAND[name] = draw


def _flat(g, cx, cy):
    return [(Flat(g), cx - g.shape[1] // 2, cy - g.shape[0] // 2)]


STAR = '.....a..... .....a..... ....aaa.... aaaaaaaaaaa .aaaaaaaaa. ..aaaaaaa.. ..aaaaaaa.. ..aaa.aaa.. .aa.....aa.'
coin('coin', 'Y', 'y', STAR)
coin('coin-new', 'O', 'o', '..zz.. .zzz.. zzzz.. ..zz.. ..zz.. ..zz.. ..zz.. zzzzzz zzzzzz', extra=[(SPARK, 17, 1)])
coin('coin-poison', 'C', 'c', '.wwwww. wwwwwww w##w##w w##w##w wwwwwww .ww#ww. .wwwww. .w#w#w.', extra=[(grid('.D. DDD cDc .c.'), 17, 16)])
HOLES = '##...## ##...## ....... ....... ##...## ##...##'
coin('button', 'u', 'S', HOLES)
coin('button-gold', 'a', 'Y', HOLES)


def chip(name, rim, gap, fill, glyph, stain=()):
    def draw():
        g = disc(10, rim, fill, 3)
        yy, xx = np.mgrid[-10:11, -10:11]
        d, a = np.hypot(xx, yy), (np.degrees(np.arctan2(yy, xx)) + 382.5) % 60
        g[(d <= 10.2) & (d > 7) & (a < 24)] = COLOR[gap]
        g[(d <= 7) & (d > 6)] = -2
        return stack((g, 0, 0), *_flat(glyph, 10, 10), *stain)
    HAND[name] = draw


chip('chip-fast', 'r', 'w', 'R', BOLT)
chip('chip-gold', 'y', 'k', 'Y', grid('...l... ...l... lllllll .lllll. ..lll.. .ll.ll. .l...l.'))
chip('chip-rusty', 'z', 'B', 'n', grid('.b...b. bbb.bbb .bbbbb. ..bbb.. .bbbbb. bbb.bbb .b...b.'),
     [(Flat(grid('O.. OO. .Oo ..O')), 2, 3), (Flat(grid('.O. OoO .OO')), 14, 13)])


def watch(name, rim, fill, hands, knob='Y', extra=(), wide=False):
    def draw():
        top = grid('.kkk. .kkk. ..k..' if wide else '.kkk. k...k .kkk.', swap=('k', knob))
        r = 8.5
        g = disc(r, rim, fill, 2)
        ticks = grid('....H.... ......... ......... ......... H.......H ......... ......... ......... ....H....')
        return stack((shade(top), 6, 0), (g, 0, 3), *_flat(ticks, 8, 11), *_flat(grid(hands), 8, 11), *extra)
    HAND[name] = draw


watch('pocketwatch', 'Y', 'w', '..#.. ..#.. ..#.. ..### ..... ..... .....')
watch('compass', 'b', 'w', '....r ...rr ..rr. .G#G. .GG.. GG... G....', 'b')
watch('compass-steel', 'G', 's', '..r.. ..r.. .rrr. .w#w. .www. ..w.. ..w..', 'G', [(SPARK, 16, 1)])
watch('compass-crazy', 'V', 'w', 'r...... rr...u. .rr.uu. ..r#u.. .uu.rr. .u...rr ......r', 'V')
watch('stopwatch', 'h', 'g', '....# ...#. ..#.. ..#.. ..... ..... .....', 'h', wide=True)
watch('stopwatch-broken', 'O', 'N', '.#..... ..#..#. ..##.#. ...##.. ...#... ..#.... ..##... ....#..', 'O', wide=True)


@hand('stopwatch-turbo')
def _():
    return stack((shade(grid(FLAME)), 13, 0), (grid('.kkk. .kkk. ..k..', swap=('k', 'R')), 6, 1), (disc(8.5, 'r', 'w', 2), 0, 4), *_flat(BOLT, 8, 12))


# ---------- casa y luz ----------
LANTERN = """......aa .....a.. ....a... ....aaaa ....YYYY ...nBBBB ..nnnnnn ..n#lyyy ..n#lyyo ..n#lyow
..n#yyow ..n#yyow ..n#yyoo ..n#Yyyo ..nnnnnn .nBBBBBB .nBBBBBB .nnnnnnn"""
simple('lantern', LANTERN)
SMALL_LAMP = """...aaaaa... ..a.....a.. ..YYYYYYY.. .BBBBBBBBB. .n#lyyyY#n. .n#lyoyY#n. .n#lowoY#n. .n#yowoY#n. .n#yyoyY#n. .BBBBBBBBB. .nnnnnnnnn."""


@hand('lantern-double')
def _():
    a = grid(SMALL_LAMP)
    return stack((a, 10, 0), (a, 0, 9))


@hand('lantern-blind')
def _():
    band = grid('wwwwwwwwwwwwwwwww.ww wwwwwwwwwwwwwwwwwww. EEEEEEEEEEEEEEEE.ww. ................w.ww')
    return stack((shade(grid(LANTERN, True, ('lyowY', 'HHHHk'))), 1, 0), (band, 0, 8))


simple('table-lamp', """......ttttt ......ttttt .....tttttt .....tttttt ....ttttttt ....TTTTTTT ...TTTTTTTT ...xxxxxxxx
........lll ........yll .........yy ..........Y ..........Y ..........Y ..........Y .........YY .......YYYY ......aaaaa ......aaaaa""")
simple('candle-cursed', """........D .......cD .......cD ......ccD .......cD ........k ......MMM ......VVV .....VVVV .....Vwww .....wwww
.....w##w .....w##w .....wwww .....Vw#w ....VVVVV ...mVVVVV ..mmVVVVV ..mmmmmmm""")

# ---------- cofres, campanas y mecanismos ----------


@hand('key-chest')
def _():
    chest = grid("""..nBBBBBBBB .YYBBBBBBBB .YYbbbbbbbb YYYBBBBBBBB YYYYYYYYYYY aaaaaaayyyy YYBBBBBy##y YYbbbbbyy#y YYBBBBByyyy
    YYbbbbbbbbb YYBBBBBBBBB aannnnnnnnn""", True)
    # La columna central se comparte: la cerradura queda de siete píxeles.
    key = grid('.ggg............ gG.Ggggggggggggg g...gGGGGGGGGGGG gG.Gg.....gG.gG. .GGG......gG.gG.')
    return stack((chest, 0, 7), (key, 3, 0))



@hand('bell-double')
def _():
    small = '....aa ....YY ...Yyy ..Yyyy ..Yyyy ..Yyyy .Yyyyy .aaaaa YYYYYY .....n'
    return stack((shade(grid(small, True, ('aYyn', 'HhGk'))), 10, 0), (shade(grid(small, True)), 0, 9))






METRO = """.....nnn ....nBBB ....nB## ....nB#g ...nBB#g ...nB##g ...nB#yy ..nBB#yy ..nB###g ..nB###g ..nB###g .nBBBBBB
.nbbbbbb .nBBBBBB nBBBBBBB nnnnnnnn"""
simple('metronome', METRO)
simple('metronome-slim', """....kk ...kHH ...kHH ...k#r ..kH#r ..kH#r ..kH#g ..k##g ..k##g ..k##g .kH##g .k###g .k###g .kHHHH kHHHHH kHyHyH kkkkkk""")
simple('periscope-twisted', """..tttttt....... .tttttttT...... sstttttttT..... ss#tttttTT..... ss#..tttTT..... .....tttTT..... ....tttTT......
...tttTT....... ..ttttT........ ..tttT......... ..tttTT........ ...tttTT....... ....tttTT...... .....tttT...... .....tttT......
.....tttT...... ....xxxxxx..... ....hhhhhh..... ...hhhhhhhh....""", False, shaded=False)
COIL = '.gggggggggG. gG########Gh hGGGGGGGGGhh .#hhhhhhhh#.'
simple('spring', ' '.join([COIL] * 5), False, shaded=False)


@hand('spring-naughty')
def _():
    face = grid('VV.......VV mVV.....VVm .mVrrrrrVm. ..rrrrrrr.. .rww#r#wwr. .rww#r#wwr. .rrrrrrrrr. .r#rrrrr#r. .Rr#####rR. ..RRRRRRR..')
    coil = grid('.rrrrrrrrR. rR#######Rq qRRRRRRRRqq .#qqqqqqq#.')
    return stack((np.vstack([coil] * 3), 0, 9), (face, 0, 0))


def hourglass(frame, sand):
    text = """nBBBBBBB nnnnnnnn .gssssss .gssssss .gsNNNNN ..gsNNNN ...gsNNN ....gsNN .....gsN ....gssN ...gsssN ..gssssN .gsssNNN .gssNNNN
.gsNNNNN nBBBBBBB nnnnnnnn"""
    return grid(text, True, ('nBN', frame + sand))


HAND['hourglass'] = lambda: stack((hourglass('nB', 'o'), 0, 0))
HAND['hourglass-extra'] = lambda: stack((hourglass('Uu', 'y'), 0, 0), (disc(4, 'c', 'c', 1), 10, 9), *_flat(grid('..w.. ..w.. wwwww ..w.. ..w..'), 14, 13))

# ---------- cartas, papeles y sellos ----------
simple('deal-dirty', """WwwwwwwwwwwwwW wwwwwwwwwwwwwW wEEEEEEwwwwwwW wwwwwwwwwwwwwW wEEEEEEEEEEwwW wwwwwwwwwwwwwW wEEEEEEEEwBBBW wwwwwwwwwBBBBB
wEEEEEwwwwBBBW wwwwwwwwwwwwwW wBBwwwwwwwwwwW BBBBwwwwRRRwwW BBBBwwwRrrrRwW wBBwwwwRrprRwW wwwkwkwRrrrRwW wkkwkwwwRRRwwW WWWWWWWRRWRRWW .......R...R..""", False, shaded=False)
simple('speeding-ticket', """RRRRRRRRRRRRRR rrrrrrrrrrrrrr rwwwwwwwwwwwwr rrrrrrrrrrrrrr wwwwwwwwwwwwwW wEEEEEEEEwwwwW wwwwwwwwwwwwwW wEEEEEwwwwwwwW wwwwwwwwwwwwwW
wwwwwrrrrwwwwW wwwwrrwwrrwwwW wwwrrww#wrrwwW wwwrrww#wrrwwW wwwrrw##wrrwwW wwwwrrwwrrwwwW wwwwwrrrrwwwwW wwwwwwwwwwwwwW WwWwWwWwWwWwWW .W.W.W.W.W.W.W""", False, shaded=False)
simple('pamphlet', """rrrrrrrrrrrrrr rwrwwrwrwwrwrr rrrrrrrrrrrrrr RRRRRRRRRRRRRR wwwwwwwwwwwwwW wwwwNNNNNwwwwW wwwNbNbNbNwwwW wwwNbNbNbNwwwW wwwNbNbNbNwwwW
wwNNNNNNNNwwwW wwNNNNNNNNwwwW wwwNNNNNNNwwwW wwwwNNNNNwwwwW wwwwrrrrrwwwwW wwwwrrrrrwwwwW wwwwwwwwwwwwwW wEEEEEEEEEEEwW wwwwwwwwwwwwwW WWWWWWWWWWWWWW""", False, shaded=False)
simple('tarot', """YYYYYYYY YAAAAAAA YAyyyyyy YAyyyyyA YAyyAyyA YAyyyAyy YAyyyyll YAyyylll YAAyylll YAyyylll YAyyyyll YAyyyAyy YAyyAyyA YAyyyyyA YAyyyyyy
YAyaaaay YAyyyyyy YAAAAAAA YYYYYYYY""")




@hand('pact-dark')
def _():
    scroll = grid("""nBBBBBBB nnnnnnnn .NNNNNNN .NbbbbNN .NNNNNNN .NNNNNRR .NNNNRNR .NNNRNNR .NNRRRRR .NNNRNRN .NNNRRNR .NNNNRRR .NNNNNNN .NbbbNNN nBBBBBBB nnnnnnnn""", True)
    horn = grid('r.... rr... Rrr.. .Rrr. ..Rrr ...RR')
    return stack((horn, 0, 0), (horn[:, ::-1], 14, 0), (scroll, 2, 4))


# ---------- seres, comida y magia ----------
simple('coup', """..........B ..........b ..........B .......YYYY .........gG .........gG r........gG Y..r.....gG yy.Y..r..gG yyyyy.Yy.gG yyyyyyyy#gG
yyyyyyyyy#g yyyyyyyyyy# YYYYYYYYYYY aYrrYYYsYYR aYYYYYYYYYY aaaaaaaaaaa""")
simple('smoke-bomb', """......gggg ....gggggg ..gggwwggg .ggggggggg .gggGgggGg ..GGGgGGgg ....GG.GGG ........GG .......#hh .......#HH .....kkkkk ....kkHHkk
...kkHhHkk ...kkHHkkk ...kkkkkkk ...kkkkkkk ...kkkkkkk ....kkkkkk .....kkkkk""")
simple('flashbang', """l.......YY .ll.....hh ..ll..HHHH ...l.hhhhh .....Ghhhh .....Ghhhh .....Ghhhh ll...yyyyy lll..yyyyy ll...yyyyy .....Ghhhh .....Ghhhh ...l.Ghhhh
..ll.Ghhhh .ll..HHHHH l....HHHHH""")
simple('totem', """....bbbbbbb ....bbbbbbb ....bbyyybb ....bby#ybb ....bbbbbbb ....b#####b ....BBBBBBB VV..mmmmmmm VVVVVVVVVVV .VVVVDD#VVV ..VVVVVVVVo
....VVVVVoo ....mmmmmmm ....rrrrrrr ....rrww#rr ....rrrrrrr ....r#w#w#w ....r###### ....RRRRRRR""".replace('bbyyybb', 'bbyyybB').replace('bby#ybb', 'bby#ybB'))
@hand('siren-shell')
def _():
    shell = grid(""".......iiw .....iiIiw ....iiIiiw ...iiIiiIw ..iIiiIiIw .iiIiiIiIw .iiiIiIiIw .iiiIiIiIw ..iiiIiIIw ...iiIiIIw ....iiIIIw .....jIIII
    ....jjjjjj ....iiijjI""", True)
    note = grid('..SSS ..S.S ..S.. SSS.. SSS..')
    return stack((shade(shell), 0, 6), (note, 14, 0))


simple('batwings', """..V........ .mV........ .mVV....... mVVVV...V.V mVVVVV..VVV mVvVvVVVVyV mVvVvVvVVVV mVvVvVvVvVV mV.vV.vVvVV m..V..VV.VV ...V...V..V""")
simple('blindfold', """................kk... .kkkkkkkkkkkkkkkHHk.. kHHHHHHHHHHHHHHkkHkk. kHhhHHHHHHhhHHHk.kHHk kHHHHHHHHHHHHHHk..kHk kkHHHHHkkHHHHHkk..kHk
.kkkkkk..kkkkkk....kk""", False, shaded=False)
@hand('scales-gold')
def _():
    post = grid('....l.... ...yyy... ....y.... ....y.... ....y.... ....y.... ....y.... ....y.... ....y.... ....y.... ....y.... ....y.... ...yyy... ..yyyyy.. .YYYYYYY. YYYYYYYYY'
                .replace('....y....', '...yyY...'))
    beam = grid('yyyyyyyyyyyyyyyyyyyyy YYYYYYYYYYYYYYYYYYYYY')
    pan = grid('..Y.. .Y.Y. .Y.Y. Y...Y yyyyyyy YYYYYYY .aaaaa.'.replace('..Y..', '...Y...').replace('.Y.Y.', '..Y.Y..').replace('Y...Y', '.Y...Y.'))
    return stack((post, 6, 0), (pan, 0, 5), (pan, 14, 5), (beam, 0, 3))




@hand('ice-dry')
def _():
    ice = grid('....wwwwww ..wwssssss wwssssssss wsssssssss Ssssssssss SSSsssssss SSSSSsssss SSSSSSSsss SSSSSSSSSs SSSSSSSSSS SSSSSSSSSS SSSSSSSSSS', True)
    ice[4:, 10:][ice[4:, 10:] == COLOR['S']] = COLOR['u']
    puff = grid('..ggg... .ggggg.. ggggggg. gggggggg GGGGGGGG')
    return stack((ice, 1, 0), (puff, 0, 11), (puff, 13, 11), (puff, 6, 13))




@hand('blind-bet')
def _():
    def layer(a, b):
        return grid('.aawwaaawwaaawwaa. abbwwbbbwwbbbwwbba .bbwwbbbwwbbbwwbb.', swap=('ab', a + b))
    band = grid('.................kk .kkkkkkkkkkkkkkkkHk kHHHHHHHHHHHHHHHHk. kHHkHkHHHHHkHkHHHkk kHHHkHHHHHHHkHHHHHk kHHkHkHHHHHkHkHHHkk .kkkkkkkkkkkkkkkk..')
    return stack((layer('u', 'U'), 0, 15), (layer('c', 'C'), 0, 12), (layer('r', 'R'), 0, 9), (layer('u', 'U'), 0, 6), (layer('r', 'R'), 0, 0), (band, 0, 2))


# ---------- dados ----------
SPOTS = {1: [(1, 1)], 2: [(0, 0), (2, 2)], 3: [(0, 0), (1, 1), (2, 2)], 4: [(0, 0), (0, 2), (2, 0), (2, 2)],
         5: [(0, 0), (0, 2), (1, 1), (2, 0), (2, 2)], 6: [(0, 0), (0, 1), (0, 2), (2, 0), (2, 1), (2, 2)]}


def die(top, left, right, pip, faces, s=10):
    """Dado visto desde una esquina, con caras de `s` columnas y puntos de un píxel (dos si es grande)."""
    w, slope = 2 * s, 0.5
    h = int(s * 2.05)
    g = np.full((h + 1, w), -1)
    for x in range(w):
        d = min(x, w - 1 - x)
        roof = round((s - 1 - d) * slope)
        eave = round(d * slope + (s - 1) * slope)
        foot = min(h, eave + s)
        g[roof:eave, x] = COLOR[top]
        g[eave:foot + 1, x] = COLOR[left if x < s else right]
        g[eave, x] = COLOR[top] if s > 6 else g[eave, x]
    g[round((s - 1)):, s - 1] = np.where(g[round((s - 1)):, s - 1] >= 0, -2, -1)
    big = s >= 9
    def dot(y, x):
        if 0 <= y < h + 1 and 0 <= x < w and g[y, x] >= 0:
            g[y, x] = COLOR[pip]
    step = s * 0.3
    for face, n in zip(('t', 'l', 'r'), faces):
        for u, v in SPOTS[n]:
            u, v = u - 1, v - 1
            if face == 't':
                x, y = s - 0.5 + (u - v) * step, (s - 1) * slope + (u + v) * step * slope
            elif face == 'l':
                x, y = (s - 1) / 2 - 0.3 + u * step, (s - 1) * slope * 1.5 + s / 2 + 0.8 + u * step * slope + v * step
            else:
                x, y = w - (s - 1) / 2 - 0.6 + u * step, (s - 1) * slope * 1.5 + s / 2 + 0.8 - u * step * slope + v * step
            y, x = int(round(y)), int(round(x))
            dot(y, x)
            if big and n < 4:
                dot(y, x + 1), dot(y + 1, x), dot(y + 1, x + 1)
    return g


HAND['die'] = lambda: stack((die('p', 'r', 'R', 'w', (1, 5, 3)), 0, 0))
HAND['dice-loaded'] = lambda: stack((die('w', 'W', 'e', 'r', (6, 6, 6)), 0, 0))
HAND['dice-chipped'] = lambda: stack((die('M', 'v', 'V', 'w', (1, 2, 3)), 0, 0), *_flat(grid('...#. ..#.. .##.. ..#.. .#... .#...'), 15, 9))
HAND['dice-casino'] = lambda: stack((die('h', 'H', 'k', 'y', (2, 3, 5)), 0, 0))
HAND['dice-double'] = lambda: stack((die('S', 'u', 'U', 'w', (1, 4, 2), 7), 8, 0), (die('p', 'r', 'R', 'w', (1, 5, 3), 7), 0, 7))
CLOVER = grid('.cc.cc. cccCccc ccCCCcc .CCCCC. ccCCCcc cccCccc .cc.cc. ...C... ..C....')
HAND['dice-luck'] = lambda: stack((die('D', 'c', 'C', 'w', (1, 4, 2), 9), 0, 0), (CLOVER, 13, 12))


@hand('dice-bone')
def _():
    bone = grid('.WW.... WWWW... WWWWW.. .WWWWW. ..WWWWW')
    return stack((bone, 0, 0), (bone[::-1, ::-1], 14, 16), (die('w', 'W', 'e', 'n', (1, 3, 2), 7), 3, 3))


@hand('dice-cup')
def _():
    cup = shade(grid('..BBBBBB .Bnnnnnn Bnnnnnnn BBnnnnnn bBBBBBBB bbbbbbbb .bbbbbbb .YYYYYYY .bbbbbbb .bbbbbbb ..bbbbbb ..bbbbbb ..BBBBBB', True))
    return stack((cup, 0, 0), (die('p', 'r', 'R', 'w', (1, 4, 2), 5), 11, 10), (die('w', 'W', 'e', 'n', (1, 2, 1), 5), 2, 11))

# ---------- tazas ----------
MUG = """bbbbbbbbbbbbb.... bnnnnnnnnnnnbbb.. bBnnnnnnnnnBb..b. bbBBBBBBBBBbb...b bbbbbbbbbbBbb...b bNbbbbbbbbBBb...b bNbbbbbbbbBBb..b.
bNbbbbbbbbBBbbb.. bbbbbbbbbBBBb.... .bbbbbbbBBBb..... ..BBBBBBBBB......"""
STEAM = grid('.G. G.. G.. .G. .G. G..')
CUP = """...tttttttttttt.... ...tBBBBBBBBBBttt.. ...ttBBBBBBBBtt..t. ...tttttttttttt..t. ...tttttttttTTtt... ....tttttttTTT..... .....tttttTTT......
sttttTTTTTTttttttt. .TTTTTTTTTTTTTTTT.. ...xxxxxxxxxxxx....""".replace('stt', 'ttt')


def mug(swap=None):
    return grid(MUG, swap=swap)


HAND['coffee'] = lambda: stack((mug(), 0, 7), (STEAM, 3, 0), (STEAM, 8, 0))
HAND['coffee-express'] = lambda: stack((mug(('bNB', 'rpR')), 0, 7), (STEAM, 3, 0), (BOLT, 12, 0))
HAND['coffee-double'] = lambda: stack((mug(('bNB', 'gwG')), 5, 0), (mug(), 0, 9))
HAND['teacup'] = lambda: stack((grid(CUP), 0, 7), (STEAM, 6, 0), (STEAM, 11, 0))
HAND['tea-strong'] = lambda: stack((grid(CUP, swap=('tTx', 'rRq')), 0, 7), (STEAM, 6, 0), (BOLT, 12, -1))

# ---------- cepo, sierra y puño ----------


def bear_trap():
    yy, xx = np.mgrid[-8:9, -10:11]
    d = np.hypot(xx / 10.3, yy / 8.3)
    g = np.where(d <= 1, -2, -1)
    g[(d <= 1) & (d > 0.8)] = COLOR['h']
    g[(d <= 1) & (d > 0.8) & (xx + yy > 5)] = COLOR['H']
    g[(d <= 1) & (d > 0.8) & (xx + yy < -7)] = COLOR['G']
    # Dientes en triángulo desde los dos arcos hacia el centro.
    for cx in (-6, -2, 2, 6):
        lip = int(round(8.3 * 0.8 * np.sqrt(max(0, 1 - (cx / 8.3) ** 2))))
        for i, half in enumerate((1, 1, 0)):
            for sx in range(-half, half + 1):
                for s in (-1, 1):
                    y, x = s * (lip - i) + 8, cx + sx + 10
                    if g[y, x] == -2:
                        g[y, x] = COLOR['g' if s < 0 else 'G']
    g[8, 1:20] = COLOR['H']
    g[7:10, 8:13] = COLOR['G']
    g[9, 8:13] = COLOR['h']
    return g


HAND['beartrap'] = lambda: stack((bear_trap(), 0, 0))


@hand('trap-hidden')
def _():
    leaf = '..ccc .cCcc cCccc Ccc.. C....'
    a, b = grid(leaf), grid(leaf, swap=('cC', 'OB'))
    return stack((bear_trap(), 0, 2), (a, 0, 14), (b[:, ::-1], 5, 16), (a[:, ::-1], 11, 16), (b, 16, 14), (a, 16, 0), (b[:, ::-1], 0, 0))


@hand('sawblade')
def _():
    yy, xx = np.mgrid[-10:11, -10:11]
    d, a = np.hypot(xx, yy), np.degrees(np.arctan2(yy, xx)) % 30
    g = np.where(d <= 8.2 + 2.6 * (a / 30), COLOR['G'], -1)
    g[(g >= 0) & (xx + yy > 5)] = COLOR['h']
    g[(g >= 0) & (xx + yy < -5) & (d < 7)] = COLOR['g']
    g[(d <= 3.2)] = COLOR['H']
    g[(d <= 1.5)] = -2
    return stack((g, 0, 0))


simple('knuckles', """..yyy..yyy. .yyyyyyyyyy yy###yy###y yy###yy###y yy###yy###y yyyyyyyyyyy .Yyyyyyyyyy ...yy...yy. ...yy...yy. ...yyyyyyyy ....YYYYYYY""")

# ---------- frío y tela ----------


@hand('snowflake')
def _():
    yy, xx = np.mgrid[-10:11, -10:11]
    ax, ay = abs(xx), abs(yy)
    hi, lo = np.maximum(ax, ay), np.minimum(ax, ay)
    g = np.full((21, 21), -1)
    g[(lo == 0) | ((ax == ay) & (hi <= 7)) | ((lo == hi - 6) & (lo <= 3))] = COLOR['s']
    g[hi + lo <= 2] = COLOR['w']
    return stack((g, 0, 0))


@hand('spiderweb')
def _():
    n = 21
    yy, xx = np.mgrid[0:n, 0:n]
    r, a = np.hypot(xx, yy), np.degrees(np.arctan2(yy, xx))
    # Tela de esquina: entre hilo e hilo los arcos se comban hacia la esquina.
    sag = 2.6 * np.sin(np.radians((a % 30) * 6))
    g = np.where(r + sag <= 20, -2, -1)
    for ring_r in (6.5, 13, 19.5):
        g[abs(r + sag - ring_r) < 0.62] = COLOR['g']
    for k in (0, 30, 60, 90):
        t = np.arange(0, 20.5, 0.4)
        g[np.round(t * np.sin(np.radians(k))).astype(int), np.round(t * np.cos(np.radians(k))).astype(int)] = COLOR['G']
    spider = grid('k..k..k .k.k.k. ..kkk.. kkrkrkk ..kkk.. .k.k.k. k..k..k', swap=('k', 'H'))
    return stack((g, 0, 0), (spider, 13, 13))


# ---------- seres y joyas ----------


@hand('ring-tactical')
def _():
    yy, xx = np.mgrid[-7:8, -7:8]
    d = np.hypot(xx, yy)
    band = np.where((d <= 7.3) & (d > 4.6), COLOR['G'], -1)
    band[(band >= 0) & (xx + yy < -3)] = COLOR['g']
    band[(band >= 0) & (xx + yy > 5)] = COLOR['h']
    cross = grid('....#.... ....#.... ......... ......... ##..r..## ......... ......... ....#.... ....#....')
    return stack((band, 0, 7), (disc(4.5, 'T', 't', 1), 2, 0), *_flat(cross, 7, 5))


@hand('heart-pure')
def _():
    heart = shade(grid('..www.www.. .wwwwwwwww. wwwwwwwwwww wwwwwwwwwww wwwwwwwwwww .wwwwwwwww. ..wwwwwww.. ...wwwww... ....www.... .....w.....'))
    wing = grid('gg.... gggg.. Gggggg gggggg Gggggg .ggggg .Ggggg ..Gggg ...Ggg')
    halo = grid('.yyyyyyy. yy.....yy .YYYYYYY.')
    return stack((wing, 0, 4), (wing[:, ::-1], 15, 4), (heart, 5, 6), (halo, 6, 0))


@hand('dare')
def _():
    fire = shade(grid(""".........o ....o...oo ....oo..oo ..o.oo.ooo ..oo.ooooo .ooo.ooooo .ooooooooo oooooooooy ooooooooyy oooooooyyy ooooooyyyy ooooooyyyy
    oooooyyyyy oooooyyyyy Ooooyyyyyy .Oooyyyyyy .OOoyyyyyy ..OOyyyyyy ...OOyyyyy""", True))
    skull = grid('.wwwwwww. wwwwwwwww w##www##w w##www##w wwww#wwww .wwwwwww. ..w#w#w.. ..w#w#w..')
    return stack((fire, 0, 0), (skull, 5, 9))


@hand('egg-phoenix')
def _():
    egg = shade(grid("""....rr ...rrr ..rprr ..rprr .rprrr .rprrr .rrrrr yrryrr yyyyyy ryyryy rrrrrr rrrrrr Rrrrrr .Rrrrr ..RRRR""", True))
    fire = shade(grid('o......... oo....o... .oo..oo..o ooo.oooo.o oooooyooyo .ooyyyyyyy ..oyylllll ...ooyyyyy', True))
    return stack((egg, 4, 0), (fire, 0, 12))


ROSE = """....rrrrr.... ..rrRRRRrrr.. .rrRrrrrRrrr. .rRrrRRrrRrr. .rRrRrrRrRrR. .rrRrRRrRrrR. .RrrRRRRrrRR. ..RRrrrrRRR.. ....RRRRR.... .....cC......
.cc..cC..cc.. .ccC.cC.cCc.. ..CCccCcCC... .....cC...... .....cC...... .....cC...... .....CC......"""
HAND['rose'] = lambda: stack((grid(ROSE), 0, 0))
HAND['rose-gold'] = lambda: stack((grid(ROSE, swap=('rR', 'ya')), 0, 0), (SPARK, 14, 1))


@hand('rose-black')
def _():
    thorn = grid('r.. rrr r..')
    return stack((grid(ROSE, swap=('rRcC', 'HkEn')), 0, 0), (thorn, 9, 9), (thorn[:, ::-1], 1, 14))


coin('mysticcoin', 'h', 'G', 'H...H...H HH..H..HH HHH.H.HHH HHHHHHHHH HHHHHHHHH .HHHHHHH. ......... .HHHHHHH.')


@hand('wax-seal')
def _():
    tail = grid('YYYY YYYY YYYY YYYY YY.Y Y...')
    rook = grid('p.ppp.p ppppppp .ppppp. ..ppp.. ..ppp.. ..ppp.. .ppppp. ppppppp')
    return stack((tail, 3, 14), (tail[:, ::-1], 12, 14), (disc(8.5, 'r', 'R', 2), 1, 0), *_flat(rook, 9, 8))


@hand('pact-dark')
def _():
    scroll = grid('nBBBBBBB nnnnnnnn' + ' .NNNNNNN' * 12 + ' nBBBBBBB nnnnnnnn', True)
    skull = grid('.RRRRRRR. RRRRRRRRR R##RRR##R R##RRR##R RRRR#RRRR .RRRRRRR. ..R#R#R.. ..R#R#R..')
    horn = grid('r.... rr... Rrr.. .Rrr. ..Rrr ...RR')
    return stack((horn, 0, 0), (horn[:, ::-1], 14, 0), (scroll, 2, 4), *_flat(skull, 9, 12))

# ---------- huchas ----------
PIG = """...i.....iiiii...... ..iii.iiiiiiiiii.... ..iiiiii#####iiiii.. .iiiiiiiiiiiiiiiii.i .i#iiiiiiiiiiiiiiii. iiiiiiiiiiiiiiiiiI..
I#iiiiiiiiiiiiiiII.. iiiiiiiiiiiiiiiiII.. .iiiiiiiiiiiiiiiII.. ..iiiiiiiiiiiiiII... ...iiiiiiiiiiIII.... ...iiIIIIIIIiiI..... ...ii.......ii...... ...II.......II......"""
HALO = grid('.yyyyyyyyy. yy.......yy .YYYYYYYYY.')
TOKEN = grid('.yyy. yyayy yyayy yyayy .YYY.')


def pig(swap=None):
    return grid(PIG, swap=swap)


HAND['piggybank'] = lambda: stack((pig(), 0, 0))
HAND['piggy-eternal'] = lambda: stack((pig(('iI', 'yY')), 0, 5), (HALO, 3, 0))
HAND['piggy-full'] = lambda: stack((TOKEN, 8, 0), (pig(), 0, 4), (TOKEN, 0, 15), (TOKEN, 15, 15), (TOKEN, 7, 16))
HAND['piggy-fast'] = lambda: stack((pig(('iI', 'Su')), 2, 0), *_flat(BOLT, 12, 6), (grid('sss'), 17, 14), (grid('ssss'), 17, 10))

# ---------- varios ----------


@hand('poison-slow')
def _():
    bottle = grid('....BBB ....bbb ....BBB ...vvvv ....Vvv ....Vvv ...Vvvv ..Vvvvv .VvMvvv .VvvMvv VVvvvvv VVvvvvv VVvvvvv VVvvvvv .VVvvvv .VVVVvv ..VVVVV', True)
    skull = grid('.www. w#w#w wwwww .www. .w.w.')
    glass = grid('BBBBBBB .soooS. ..soS.. ...o... ..soS.. .sooos. BBBBBBB')
    return stack((shade(bottle), 0, 0), *_flat(skull, 6, 11), (glass, 10, 12))


@hand('slingshot-crazy')
def _():
    fork = grid('vv...... vV...... vV...... vVV..... .vVV.... ..vVV... ...vVVVV ....vvVV ......vV ......vV ......vV ......vV ......vV ......vV ......VV', True)
    band = grid('y............ .yy.......yy. ...yyyyyyy...')
    swirl = grid('.sssss. ss###ss s#sss#s s#s##ss s#ssss# ss####s .sssss.')
    return stack((fork, 0, 6), (band, 1, 7), (swirl, 4, 3), (SPARK, 0, 0), (SPARK, 12, 0))


@hand('mushroom-dizzy')
def _():
    cap = shade(grid(""".......VVVV .....VVvvvv ...VVvvvvvv ..Vvvvvvvvv .Vvvvvvvvvv .Vvvvvvvvvv Vvvvvvvvvvv Vvvvvvvvvvv VVvvvvvvvvv VVVVVVVVVVV .mmEEEEEEEE
    ......WWwww ......WWwww ......WWwww .....WWwwww .....WWwwww .....EEEEEE""", True))
    return stack((cap, 0, 0), *_flat(grid('yyyyyyyyy. ........y. yyyyyyy.y. y.....y.y. y.yyy.y.y. y.y...y.y. y.yyyyy.y.'), 10, 5))


@hand('bulb-flicker')
def _():
    base = grid('hhhhh HHHHH hhhhh HHHHH .kkk.')
    ray = grid('y. .y')
    return stack((base, 7, 15), (disc(7, 'h', 'H', 2), 2, 1), *_flat(BOLT, 9, 8), (ray, 0, 1), (ray[:, ::-1], 17, 1), (grid('yy'), -1, 8), (grid('yy'), 18, 8))


@hand('hex-nut')
def _():
    yy, xx = np.mgrid[-9:10, -10:11]
    inside = (abs(yy) <= 9) & (abs(xx) + abs(yy) * 0.56 <= 10.4)
    g = np.where(inside, COLOR['G'], -1)
    g[inside & (xx + yy > 6)] = COLOR['h']
    g[inside & (xx + yy < -6)] = COLOR['g']
    d = np.hypot(xx, yy)
    g[d <= 6.3] = COLOR['H']
    g[d <= 4.6] = -1
    return stack((g, 0, 0))


@hand('eternal-flame')
def _():
    fire = shade(grid('......u ......u .....uu .....uu ....uuS .u..uSS .uu.uSS uuuuSSS uuuSSSs uuSSSss uuSSsss uuSSsss uuSSsss .uuSsss ..uuSSs', True))
    return stack((HALO, 1, 0), (fire, 0, 5))
