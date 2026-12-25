import type { PieceSymbol } from 'chess.js'
import { PROPS, type PropName } from './scenery.ts'

// Rejilla isométrica. Una casilla se nombra por `u` (hacia la derecha) y `v` (hacia quien mira); ambas tienen la misma paridad.
const HALF_W = 26
const HALF_H = 15
/** Alto de un escalón: el camino baja uno por casilla. */
const RISE = 13
/** Casillas entre dos lecciones. */
const LEG = 4
const WAVE = [0, 1, 0, -1]
const HEAD = 262
const FOOT = 250
/** Caída del río al salir de la isla. */
const FALL = 170

export interface Biome {
  /** Cielo de día. */
  air: string
  grass: [string, string]
  /** Tierra a la vista en los cortes. */
  soil: string
  leaf: string
  bloom: string
  roof: string
  wall: string
  water: string
  /** Bloque de las lecciones aprendidas. */
  tile: string
  props: PropName[]
  big: PropName[]
}

// Una por unidad, en el orden de `ROAD`; el paisaje sigue al título cuando da pie.
export const BIOMES: Biome[] = [
  { air: '#d3f0ee', grass: ['#8fd08a', '#7ec47d'], soil: '#b98a62', leaf: '#4fae7b', bloom: '#ff8f7a', roof: '#e2694f', wall: '#fff3dc', water: '#6cc9e8', tile: '#ffc857', props: ['tree', 'tree', 'bush', 'flowers', 'flowers', 'rock'], big: ['mill', 'house'] },
  { air: '#e6eefb', grass: ['#a8d5a0', '#98c993'], soil: '#c9ab8b', leaf: '#3f9479', bloom: '#f6a5c0', roof: '#7d8fd6', wall: '#ffffff', water: '#7fc4f2', tile: '#8fb4ee', props: ['cypress', 'cypress', 'column', 'bush', 'flowers'], big: ['temple', 'arch'] },
  { air: '#dbe8f4', grass: ['#f7fbff', '#e6eff9'], soil: '#8f9fc0', leaf: '#4d8f94', bloom: '#e2694f', roof: '#5470b5', wall: '#dfe6f3', water: '#9bd9f4', tile: '#7cc4ab', props: ['pine', 'pine', 'pine', 'rock', 'bush'], big: ['tower', 'tower', 'house'] },
  { air: '#ffdccb', grass: ['#d98a6a', '#cc7c5f'], soil: '#7c4a4d', leaf: '#8a5a55', bloom: '#ffb347', roof: '#8d3f43', wall: '#f1c5a8', water: '#ff9a4d', tile: '#ffb648', props: ['rock', 'rock', 'cactus', 'bush', 'lantern'], big: ['volcano', 'tower'] },
  { air: '#fdebc8', grass: ['#e9c964', '#dfbd58'], soil: '#b5744c', leaf: '#5f8f56', bloom: '#e2694f', roof: '#d4643f', wall: '#fff0d6', water: '#7cc6dc', tile: '#f39a80', props: ['cypress', 'cypress', 'wheat', 'wheat', 'bush', 'tree'], big: ['house', 'house', 'mill'] },
  { air: '#ffe3bd', grass: ['#f2bf7d', '#e9b270'], soil: '#c4704b', leaf: '#4f9c74', bloom: '#ff7f8a', roof: '#c65a3d', wall: '#f6c48f', water: '#58c0cc', tile: '#7cc4ab', props: ['cactus', 'cactus', 'rock', 'rock', 'flowers'], big: ['arch', 'arch', 'temple'] },
  { air: '#fbe0cf', grass: ['#e8b765', '#dfa957'], soil: '#8f5a48', leaf: '#dd6a3c', bloom: '#ffc857', roof: '#7f4a6b', wall: '#ffeed8', water: '#7db9d9', tile: '#f39a80', props: ['tree', 'tree', 'tree', 'bush', 'mushroom', 'rock'], big: ['house', 'tower'] },
  { air: '#c9eef4', grass: ['#f8e2ac', '#f0d698'], soil: '#d79f6b', leaf: '#3fae86', bloom: '#ff8a6b', roof: '#dc5243', wall: '#ffffff', water: '#3fc3d6', tile: '#ffc857', props: ['palm', 'palm', 'palm', 'rock', 'flowers', 'bush'], big: ['lighthouse', 'house'] },
  { air: '#f6d3cd', grass: ['#7d6a78', '#71606e'], soil: '#4d3c4d', leaf: '#a65a4c', bloom: '#ffb347', roof: '#c9493c', wall: '#d9b8ac', water: '#ff8438', tile: '#ffb648', props: ['rock', 'rock', 'lantern', 'crystal', 'cactus'], big: ['volcano', 'volcano', 'arch'] },
  { air: '#eadffa', grass: ['#b9a2e6', '#ab93dc'], soil: '#8a6a96', leaf: '#5f9d78', bloom: '#d873c4', roof: '#5b66ad', wall: '#fbf1ff', water: '#86c5f0', tile: '#ffc857', props: ['cypress', 'flowers', 'flowers', 'bush', 'tree', 'column'], big: ['mill', 'house'] },
  { air: '#d5ecd9', grass: ['#6db58b', '#60a97f'], soil: '#7d6250', leaf: '#2f8267', bloom: '#ee5f5b', roof: '#b9503f', wall: '#ffe9c9', water: '#62c4c6', tile: '#f39a80', props: ['mushroom', 'mushroom', 'mushroom', 'pine', 'tree', 'flowers'], big: ['house', 'gate'] },
  { air: '#ffe2ea', grass: ['#c3dea0', '#b5d392'], soil: '#a7776d', leaf: '#f59bb9', bloom: '#fff0f4', roof: '#d1453b', wall: '#fff6ee', water: '#84cbe6', tile: '#b39fec', props: ['tree', 'tree', 'tree', 'lantern', 'bush', 'rock'], big: ['gate', 'gate', 'temple'] },
  { air: '#dcecfb', grass: ['#d2ecfb', '#c0e1f6'], soil: '#6f8fc0', leaf: '#5d9bb8', bloom: '#8fb4ee', roof: '#6573c4', wall: '#f4faff', water: '#8fe0f0', tile: '#8fb4ee', props: ['crystal', 'pine', 'pine', 'rock'], big: ['tower', 'arch'] },
  { air: '#d8f1dc', grass: ['#5fbb7a', '#52ae6e'], soil: '#8b6b4d', leaf: '#24906c', bloom: '#ff9f43', roof: '#d9902f', wall: '#f6dfae', water: '#48c2b4', tile: '#ffc857', props: ['palm', 'palm', 'tree', 'lantern', 'flowers', 'bush'], big: ['temple', 'temple', 'gate'] },
  { air: '#d9d3f6', grass: ['#6f78c8', '#646cbc'], soil: '#4a4585', leaf: '#4f63b8', bloom: '#ff9fd0', roof: '#4b3f8f', wall: '#d8d2ff', water: '#79d3f5', tile: '#b39fec', props: ['crystal', 'crystal', 'mushroom', 'lantern', 'pine'], big: ['tower', 'lighthouse'] },
]

export interface Point { x: number; y: number }
export interface Island {
  height: number
  spots: Point[]
  goal: Point
  /** Donde la cascada se pierde en el vacío. */
  mist: Point
  /** SVG del terreno; las casillas del camino llevan `path`, y `walked` las ya recorridas. */
  land: (walked: number) => string
}

/** Azar repetible: cada unidad sale siempre igual. */
function random(seed: number) {
  let s = seed * 2654435761 >>> 0
  return () => {
    s = s + 0x6d2b79f5 >>> 0
    let t = Math.imul(s ^ s >>> 15, 1 | s)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

interface Cell { u: number; v: number; level: number; kind: 'grass' | 'path' | 'water'; tone: number; step?: number; prop?: string }
const key = (u: number, v: number) => u * 1000 + v
const spot = (u: number, v: number, level: number): Point => ({ x: u * HALF_W, y: v * HALF_H - level * RISE })

/** Pinta de atrás adelante. Las casillas de una misma fila no se tapan, así que se agrupan por color en un solo trazo. */
function paint(cells: Map<number, Cell>, rows: number[], depth: (c: Cell) => number, walked: number): string {
  let out = ''
  for (const v of rows) {
    const layers = new Map<string, string>()
    const add = (cls: string, d: string) => layers.set(cls, (layers.get(cls) ?? '') + d)
    let props = ''
    let falls = ''
    for (let u = -20; u <= 20; u++) {
      const c = cells.get(key(u, v))
      if (!c) continue
      const { x, y } = spot(u, v, c.level)
      const path = c.kind === 'path'
      const on = path && c.step! <= walked ? ' walked' : ''
      const top = c.kind === 'grass' ? `grass g${c.tone}` : `${c.kind} t${on}`
      add(top, `M${x} ${y - HALF_H}L${x + HALF_W} ${y}L${x} ${y + HALF_H}L${x - HALF_W} ${y}Z`)
      if (path) add(`inlay${on}`, `M${x} ${y - 9}L${x + 15.6} ${y}L${x} ${y + 9}L${x - 15.6} ${y}Z`)
      for (const side of [-1, 1]) {
        const front = cells.get(key(u + side, v + 1))
        const drop = front ? (c.level - front.level) * RISE : depth(c)
        if (drop <= 0) continue
        const tone = side < 0 ? 'l' : 'd'
        const face = (from: number, to: number) =>
          `M${x + side * HALF_W} ${y + from}L${x} ${y + HALF_H + from}V${y + HALF_H + to}L${x + side * HALF_W} ${y + to}Z`
        if (c.kind === 'water') {
          add(`water ${tone}`, face(0, drop))
          for (const k of [0.25, 0.55, 0.8]) {
            const sx = x + side * HALF_W * k
            const sy = y + HALF_H * (1 - k)
            // Desfasados, para que no formen filas.
            falls += `<path class="fall" style="animation-delay:-${((k * 7 + u * 0.37 + v * 0.53 + side) % 1 + 1).toFixed(2)}s" d="M${sx} ${sy + 2}V${sy + drop}"/>`
          }
          continue
        }
        if (path) {
          add(`path ${tone}${on}`, face(0, Math.min(drop, RISE)))
          if (drop > RISE) add(`soil ${tone}`, face(RISE, drop))
          continue
        }
        add(`grass ${tone}`, face(0, Math.min(7, drop)))
        const split = front ? drop : Math.max(8, drop * 0.55)
        if (split > 7) add(`soil ${tone}`, face(7, split))
        if (drop > split) add(`deep ${tone}`, face(split, drop))
      }
      if (c.prop) props += `<g transform="translate(${x} ${y})">${c.prop}</g>`
    }
    for (const [cls, d] of layers) out += `<path class="${cls}" d="${d}"/>`
    out += falls + props
  }
  return out
}

/** Isla de una unidad: terrazas que bajan con las lecciones, un río que cae por ellas y adornos donde no estorban. */
export function buildIsland(unit: number, lessons: number, piece: PieceSymbol): Island {
  const biome = BIOMES[unit % BIOMES.length]
  const rnd = random(unit + 11)
  const cells = new Map<number, Cell>()

  // El camino: un tramo recto por lección y un quiebro final hasta la meta.
  const trail: number[] = [0]
  for (let k = 0; k < lessons; k++) {
    const turn = WAVE[(k + 1) % 4] - WAVE[k % 4]
    for (let s = 0; s < LEG; s++) trail.push(trail.at(-1)! + turn)
  }
  const back = -(WAVE[lessons % 4] - WAVE[(lessons - 1) % 4])
  trail.push(trail.at(-1)! + back, trail.at(-1)! + back * 2)
  const end = trail.length - 1
  const last = end + 6
  const trailAt = (v: number) => trail[Math.max(0, Math.min(end, v))]

  const river = unit % 2 ? -1 : 1
  const wobble = Array.from({ length: 6 }, () => rnd() * 6.28)
  const wave = (n: number, i: number) => Math.sin(n * 0.7 + wobble[i]) + Math.sin(n * 0.31 + wobble[i + 1])
  const width = (v: number, side: number) =>
    Math.min(9.4 + wave(v, side < 0 ? 0 : 2) * 0.9, (v + 7) * 1.7, (last + 1 - v) * 1.9)

  for (let v = -5; v <= last; v++) {
    for (let u = -12; u <= 12; u++) {
      if ((u + v) % 2 || Math.abs(u) > width(v, u)) continue
      const away = Math.abs(u - trailAt(v))
      const step = Math.max(0, Math.min(end, v))
      const edge = away > 2 ? Math.round(wave(u, 4)) : 0
      const terrace = (n: number) => -LEG * Math.floor((Math.max(0, Math.min(end, n)) + 2) / LEG)
      const wet = Math.abs(u - river * 6.5) < 1 && v > 0
      if (away === 0 && v >= 0 && v <= end) cells.set(key(u, v), { u, v, level: -v, kind: 'path', tone: 0, step: v })
      else if (wet) cells.set(key(u, v), { u, v, level: terrace(v) - 0.5, kind: 'water', tone: 0 })
      else cells.set(key(u, v), {
        u, v, kind: 'grass',
        level: v < 0 ? 0 : v > end ? -step : terrace(v + edge),
        tone: v & 1,
      })
    }
  }

  const spots = Array.from({ length: lessons }, (_, k) => spot(trail[k * LEG], k * LEG, -k * LEG))
  const goal = spot(trail[end], end, -end)

  // Zonas que los adornos no pueden tapar: bloques, nombres, meta y el propio camino.
  type Box = [left: number, top: number, right: number, bottom: number]
  const taken: Box[] = spots.flatMap(({ x, y }): Box[] => [[x - 54, y - 40, x + 54, y + 48], [x - 88, y + 34, x + 88, y + 82]])
  taken.push([goal.x - 64, goal.y - 120, goal.x + 64, goal.y + 40])
  trail.forEach((u, v) => { const { x, y } = spot(u, v, -v); taken.push([x - 16, y - 10, x + 16, y + 8]) })
  const place = (cell: Cell, name: PropName) => {
    const { w, h, draw } = PROPS[name]
    const { x, y } = spot(cell.u, cell.v, cell.level)
    const area: Box = [x - w, y - h, x + w, y + 5]
    if (taken.some((b) => area[0] < b[2] && area[2] > b[0] && area[1] < b[3] && area[3] > b[1])) return false
    // Los adornos sí pueden solaparse entre ellos, pero solo por la copa.
    taken.push([x - w * 0.7, y - 14, x + w * 0.7, y + 5])
    cell.prop = draw(rnd(), piece)
    return true
  }
  const free = [...cells.values()].filter((c) => c.kind === 'grass' && Math.abs(c.u - river * 6.5) > 1.6)
  const shuffled = free.map((c) => [rnd(), c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c)
  const wide = shuffled.filter((c) => Math.abs(c.u) < 8.5 && c.v > -3 && c.v < last - 1)
  const landmarks: PropName[] = [...biome.big, 'statue', biome.big[0], 'statue']
  let from = 0
  for (const name of landmarks) {
    const at = wide.findIndex((c, i) => i >= from && !c.prop && place(c, name))
    if (at >= 0) from = at + 1
  }
  shuffled.forEach((c, i) => { if (!c.prop && rnd() < 0.62) place(c, biome.props[i % biome.props.length]) })

  const rows = Array.from({ length: last + 6 }, (_, i) => i - 5)
  // La roca de debajo se afila hacia el centro, como un témpano.
  const roots = new Map([...cells.values()].map((c) => [c, 26 + rnd() * 26 + Math.max(0, 9 - Math.abs(c.u)) * (c.v > end ? 9 : 3)]))
  const wet = [...cells.values()].filter((c) => c.kind === 'water').at(-1)!
  const mouth = spot(wet.u, wet.v, wet.level)
  const depth = (c: Cell) => (c.kind === 'water' ? FALL : roots.get(c)!)

  return {
    height: Math.round(HEAD + goal.y + FOOT),
    spots: spots.map(({ x, y }) => ({ x, y: y + HEAD })),
    goal: { x: goal.x, y: goal.y + HEAD },
    mist: { x: mouth.x, y: mouth.y + FALL + HEAD },
    land: (walked) => `<g transform="translate(0 ${HEAD})">${paint(cells, rows, depth, walked * LEG)}</g>`,
  }
}

/** Islote suelto para los lados del mapa. */
export function buildIslet(unit: number, piece: PieceSymbol): string {
  const rnd = random(unit + 77)
  const cells = new Map<number, Cell>()
  for (let v = -3; v <= 3; v++) {
    for (let u = -3; u <= 3; u++) {
      if ((u + v) % 2 || Math.abs(u) + Math.abs(v) * 0.8 > 3.6) continue
      cells.set(key(u, v), { u, v, level: 0, kind: 'grass', tone: v & 1 })
    }
  }
  const biome = BIOMES[unit % BIOMES.length]
  const put = (u: number, v: number, name: PropName) => { cells.get(key(u, v))!.prop = PROPS[name].draw(rnd(), piece) }
  put(0, -2, biome.props[0])
  put(0, 0, rnd() < 0.5 ? 'statue' : biome.big[0])
  put(-2, 0, biome.props[2])
  put(1, 1, biome.props.at(-1)!)
  const depth = (c: Cell) => 60 - Math.abs(c.u) * 14 + rnd() * 10
  return paint(cells, [-3, -2, -1, 0, 1, 2, 3], depth, 0)
}
