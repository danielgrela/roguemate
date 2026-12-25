import type { PieceSymbol } from 'chess.js'
import { pieceSvg } from './pieces.ts'

/**
 * Adornos de las islas del camino, como texto SVG. Todos se apoyan en (0, 0), el centro de su casilla,
 * y reciben la luz desde la izquierda, igual que las piezas: mitad clara, mitad oscura.
 * Las clases (`leaf`, `wall`, `glow`…) toman su color del paisaje en `styles.css`.
 */
export type PropName =
  | 'tree' | 'bush' | 'cypress' | 'pine' | 'palm' | 'cactus' | 'column' | 'arch' | 'house' | 'mill' | 'tower' | 'lighthouse'
  | 'mushroom' | 'crystal' | 'lantern' | 'flowers' | 'rock' | 'volcano' | 'wheat' | 'gate' | 'temple' | 'statue'

const p = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`
const shadow = (r: number) => `<ellipse class="shade" cx="3" cy="1" rx="${r}" ry="${r * 0.5}"/>`

/** Prisma isométrico de base `r` y altura `h`, con el suelo en `y`. */
function box(r: number, h: number, y = 0, x = 0, cls = 'wall') {
  const s = r * 0.577
  return p(`${cls} l`, `M${x - r} ${y}L${x} ${y + s}V${y + s - h}L${x - r} ${y - h}Z`)
    + p(`${cls} d`, `M${x + r} ${y}L${x} ${y + s}V${y + s - h}L${x + r} ${y - h}Z`)
    + p(`${cls} t`, `M${x} ${y - s - h}L${x + r} ${y - h}L${x} ${y + s - h}L${x - r} ${y - h}Z`)
}

/** Tejado a cuatro aguas; con la punta alta hace de chapitel. */
const roof = (r: number, h: number, y: number, x = 0) =>
  p('roof l', `M${x - r} ${y}L${x} ${y + r * 0.577}V${y - h}Z`) + p('roof d', `M${x + r} ${y}L${x} ${y + r * 0.577}V${y - h}Z`)

const ball = (cls: string, r: number, y: number, x = 0) =>
  p(`${cls} l`, `M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}Z`) + p(`${cls} d`, `M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}Z`)

const cone = (cls: string, r: number, h: number, y: number) =>
  p(`${cls} l`, `M0 ${y - h}L${-r} ${y}Q${-r / 2} ${y + r * 0.42} 0 ${y + r * 0.45}Z`)
  + p(`${cls} d`, `M0 ${y - h}L${r} ${y}Q${r / 2} ${y + r * 0.42} 0 ${y + r * 0.45}Z`)

const trunk = (h: number, w = 2.4) => p('wood l', `M${-w} 0V${-h}H0V1Z`) + p('wood d', `M${w} 0V${-h}H0V1Z`)
const window = (x: number, y: number) => p('glow', `M${x} ${y}v-7a3 3 0 0 1 6 ${x < 0 ? 3.4 : -3.4}v7Z`)

function crystal(x: number, y: number, r: number, h: number) {
  return p('gem l', `M${x} ${y - h}L${x - r} ${y - h * 0.68}L${x - r * 0.7} ${y - 1}L${x} ${y + 3}Z`)
    + p('gem d', `M${x} ${y - h}L${x + r} ${y - h * 0.68}L${x + r * 0.7} ${y - 1}L${x} ${y + 3}Z`)
    + p('gem t', `M${x} ${y - h}L${x - r} ${y - h * 0.68}L${x - r * 0.35} ${y - h * 0.6}Z`)
}

const crown = (r: number, y: number) =>
  [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([a, b]) => box(r * 0.3, 6, y + b * r * 0.4, a * r * 0.7)).join('')

/** Sitio que ocupa cada uno (mitad del ancho y alto) y su dibujo. */
export const PROPS: Record<PropName, { w: number; h: number; draw: (v: number, piece: PieceSymbol) => string }> = {
  tree: { w: 18, h: 50, draw: (v) => shadow(15) + trunk(14) + ball('leaf', 15 + v * 3, -27 - v * 4) + ball('leaf', 9, -20, 9) },
  bush: { w: 12, h: 18, draw: (v) => shadow(11) + ball('leaf', 9, -7, -2) + ball(v > 0.5 ? 'bloom' : 'leaf', 6, -4, 7) },
  cypress: {
    w: 10, h: 62,
    draw: (v) => {
      const h = 48 + v * 12
      return shadow(9) + trunk(6, 2) + p('leaf l', `M0 ${-h}C-5 ${-h + 14} -9 -22 -8 -11Q-6 -4 0 -4Z`) + p('leaf d', `M0 ${-h}C5 ${-h + 14} 9 -22 8 -11Q6 -4 0 -4Z`)
    },
  },
  pine: { w: 16, h: 60, draw: (v) => shadow(14) + trunk(8) + cone('leaf', 16, 22, -8) + cone('leaf', 13, 22, -20) + cone('leaf', 9.5, 20 + v * 6, -32) + cone('cap', 5, 11 + v * 3.4, -41) },
  palm: {
    w: 24, h: 56,
    draw: () => shadow(10) + p('wood l', 'M-3 1Q-4 -24 5 -41L8 -40Q1 -22 2 1Z')
      + ['M6 -41Q-6 -54 -18 -38Q-6 -45 6 -40Z', 'M6 -41Q-2 -36 -9 -23Q-7 -39 6 -43Z', 'M6 -42Q2 -56 -7 -57Q6 -62 8 -42Z'].map((d) => p('leaf l', d)).join('')
      + ['M6 -41Q18 -54 29 -38Q18 -45 6 -40Z', 'M6 -41Q16 -36 20 -22Q20 -39 6 -43Z', 'M6 -42Q12 -57 21 -55Q9 -60 6 -42Z'].map((d) => p('leaf d', d)).join('') + ball('bloom', 2.6, -39, 5),
  },
  cactus: { w: 15, h: 40, draw: () => shadow(9) + p('leaf l', 'M0 2H-5V-30A5 5 0 0 1 0 -35ZM-5 -10H-9Q-14 -10 -14 -15V-22A2.5 2.5 0 0 1 -9 -22V-16H-5Z') + p('leaf d', 'M0 2H5V-30A5 5 0 0 0 0 -35ZM5 -15H9Q14 -15 14 -20V-27A2.5 2.5 0 0 0 9 -27V-21H5Z') + ball('bloom', 3, -36) },
  column: { w: 12, h: 48, draw: (v) => box(11, 5) + box(6.5, 22 + v * 14, -4) + (v > 0.35 ? box(10, 5, -26 - v * 14) : '') },
  arch: { w: 26, h: 58, draw: () => box(8, 38, -8, -15) + box(8, 38, 9, 15) + p('wall l', 'M-23 -46L23 -20V-36L-23 -62Z') + p('wall t', 'M-23 -62L-9 -70L37 -44L23 -36Z') + p('wall d', 'M23 -36L37 -44V-28L23 -20Z') },
  house: { w: 22, h: 48, draw: (v) => box(18, 20) + p('door', 'M-12 3.5V-7L-5 -3V7.5Z') + window(6, -2) + roof(22, 24 + v * 8, -19) },
  mill: {
    w: 28, h: 74,
    draw: () => p('wall l', 'M-14 0L0 8V-50L-8 -46Z') + p('wall d', 'M14 0L0 8V-50L8 -46Z') + p('door', 'M-9 3V-9L-4 -6V6Z') + roof(11, 17, -46)
      + `<g transform="translate(-5 -47) skewY(18)"><g class="sails">${[0, 90, 180, 270].map((a) => `<path class="cloth" transform="rotate(${a})" d="M-1 0V-27H8V-7H1V0Z"/>`).join('')}</g></g>`,
  },
  tower: { w: 18, h: 74, draw: (v) => box(14, 40 + v * 12) + window(-9, -16) + window(4, -24) + crown(17, -42 - v * 12) },
  lighthouse: { w: 16, h: 84, draw: () => box(15, 6) + p('wall l', 'M-10 -5L0 1V-54L-6 -51Z') + p('wall d', 'M10 -5L0 1V-54L6 -51Z') + p('roof l', 'M-9.2 -16L0 -11V-23L-8.3 -27Z') + p('roof d', 'M9.2 -16L0 -11V-23L8.3 -27Z') + p('roof l', 'M-7.6 -36L0 -32V-42L-7 -45Z') + p('roof d', 'M7.6 -36L0 -32V-42L7 -45Z') + ball('halo', 17, -58) + box(6, 9, -52, 0, 'glow') + roof(9, 13, -61) },
  mushroom: { w: 17, h: 36, draw: (v) => shadow(10) + p('cloth', 'M-4 2Q-3 -10 -4 -18H4Q3 -10 4 2Q0 4 -4 2Z') + p('bloom l', `M0 ${-34 - v * 5}Q-16 -31 -16 -17Q-8 -12 0 -12Z`) + p('bloom d', `M0 ${-34 - v * 5}Q16 -31 16 -17Q8 -12 0 -12Z`) + '<circle class="cap l" cx="-7" cy="-22" r="2.6"/><circle class="cap l" cx="3" cy="-28" r="2"/><circle class="cap l" cx="8" cy="-19" r="2.2"/>' },
  crystal: { w: 18, h: 50, draw: (v) => `<ellipse class="aura" cy="-12" rx="24" ry="20"/>` + crystal(-9, -1, 6, 24) + crystal(9, 1, 5, 18 + v * 8) + crystal(0, 4, 8, 40 + v * 9) },
  lantern: { w: 10, h: 40, draw: () => shadow(7) + box(6, 4) + trunk(22, 1.8) + `<circle class="halo" cy="-27" r="15"/>` + box(5.5, 9, -21, 0, 'glow') + roof(8.5, 8, -29) },
  flowers: { w: 8, h: 8, draw: () => [[-9, -1], [-2, 4], [5, -3], [10, 2], [1, -6]].map(([x, y], i) => `<circle class="${i % 2 ? 'cap l' : 'bloom l'}" cx="${x}" cy="${y}" r="2.3"/>`).join('') },
  rock: { w: 13, h: 16, draw: (v) => shadow(12) + p('stone l', `M-12 1L-8 ${-9 - v * 5}L0 ${-13 - v * 6}V5Z`) + p('stone d', `M12 0L8 -7L0 ${-13 - v * 6}V5Z`) },
  volcano: { w: 40, h: 72, draw: () => p('stone l', 'M-42 -2L-13 -56L0 -51V20Z') + p('stone d', 'M42 -2L13 -56L0 -51V20Z') + p('lava', 'M-13 -56L0 -62L13 -56L0 -51Z') + p('lava', 'M-9 -54L-3 -52Q-6 -36 -2 -25Q-8 -16 -6 -4Q-12 -16 -9 -26Q-12 -40 -9 -54ZM5 -53L10 -55Q9 -44 14 -34Q8 -40 5 -53Z') + '<g class="smoke"><circle cx="-3" cy="-72" r="8"/><circle cx="7" cy="-84" r="11"/><circle cx="-4" cy="-99" r="14"/></g>' },
  wheat: { w: 12, h: 16, draw: () => [[-13, 0], [-6, 4], [0, -4], [6, 3], [13, -1], [0, 7]].map(([x, y]) => p('grain', `M${x} ${y}q-4 -9 0 -16q4 7 0 16Z`)).join('') },
  gate: { w: 30, h: 58, draw: () => box(4, 44, -8, -17, 'roof') + box(4, 44, 11, 17, 'roof') + p('roof l', 'M-23 -40L23 -14V-20L-23 -46Z') + p('roof l', 'M-29 -56L29 -23V-31L-29 -64Z') + p('roof t', 'M-29 -64L-24 -67L34 -34L29 -31Z') },
  temple: { w: 36, h: 66, draw: () => box(36, 7) + box(29, 7, -6) + [[0, -14], [-21, -2], [21, -2], [-10, 4], [10, 4], [0, 10]].map(([x, y]) => box(3.6, 25, -13 + y, x)).join('') + box(29, 6, -36) + roof(27, 17, -42) },
  statue: { w: 20, h: 66, draw: (_, piece) => box(17, 13) + `<svg x="-24" y="-56" width="48" height="48" viewBox="0 0 100 100">${pieceSvg(piece, 'w')}</svg>` },
}
