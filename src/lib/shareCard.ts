import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { ATLAS_COLS, ITEM_SPRITES, type SpriteName } from './itemSprites.ts'
import { pieceSvg, type PieceSetId } from './pieces.ts'

export interface ShareCardData {
  tone: 'win' | 'draw' | 'loss' | 'challenge'
  /** Un salto de línea lo parte en dos renglones más pequeños. */
  title: string
  subtitle: string
  fen: string
  /** Lado que queda más cerca de quien mira. */
  orientation: 'w' | 'b'
  lastMove?: { from: string; to: string }
  /** Se graban en los cantos del tablero: el primero a la izquierda y el segundo a la derecha. */
  stats: { value: string; label: string }[]
  pieceSet: PieceSetId
  board: { light: string; dark: string }
  /** Se manda junto a la imagen: dentro de ella no se podría tocar. */
  link?: string
  /** Solo en Roguelike. */
  run?: { round: number; sprites: SpriteName[] }
}

const W = 1080
const INK = '#26304d'
const FONT = '"Gabarito Variable", system-ui, sans-serif'
const BACKGROUND = { win: '#ffc857', draw: '#bfe2f6', loss: '#f2a18f', challenge: '#d5ccfa' } as const

// Tablero isométrico: punta superior y medio ancho y medio alto de casilla.
const CX = W / 2
const TOP = 440
const HALF_W = 61
const HALF_H = 33
const PIECE = 118
const SLOPE = HALF_H / HALF_W
const LEFT = CX - 8 * HALF_W
const MIDDLE = TOP + 8 * HALF_H
const FRONT = TOP + 16 * HALF_H
/** Alto de la tarjeta y grosor del tablero: sin datos que grabar en los cantos, los dos encogen. */
const sizeFor = (stats: ShareCardData['stats']) => (stats.length ? { height: 1350, thickness: 170 } : { height: 1180, thickness: 56 })
const MAX_SPRITES = 6
const SPRITE = 72

/** El tablero sin textos: un SVG usado como imagen no puede usar las fuentes de la página. */
export function boardSvg({ fen, orientation, lastMove, pieceSet, board, stats }: Pick<ShareCardData, 'fen' | 'orientation' | 'lastMove' | 'pieceSet' | 'board' | 'stats'>): string {
  const { height, thickness } = sizeFor(stats)
  // En Roguelike hay posiciones que chess.js no daría por válidas.
  const chess = new Chess(fen, { skipValidation: true })
  const checked = chess.inCheck() ? chess.turn() : undefined
  let tiles = ''
  let pieces = ''
  // De la casilla del fondo a la más cercana, para que cada pieza tape a las de detrás.
  for (let depth = 0; depth < 15; depth++) {
    for (let row = Math.max(0, depth - 7); row <= Math.min(7, depth); row++) {
      const col = depth - row
      const [file, rank] = orientation === 'w' ? [col, 7 - row] : [7 - col, row]
      const square = `${'abcdefgh'[file]}${rank + 1}` as Square
      const piece = chess.get(square)
      const x = CX + (col - row) * HALF_W
      const y = TOP + (depth + 1) * HALF_H
      const fill = piece?.type === 'k' && piece.color === checked ? '#e0705c'
        : square === lastMove?.from || square === lastMove?.to ? '#ffc857'
          : (file + rank) % 2 ? board.light : board.dark
      // El borde del mismo color tapa la rendija que deja el suavizado entre casillas.
      tiles += `<path fill="${fill}" stroke="${fill}" d="M${x} ${y - HALF_H}L${x + HALF_W} ${y}L${x} ${y + HALF_H}L${x - HALF_W} ${y}Z"/>`
      if (piece) {
        pieces += `<ellipse cx="${x}" cy="${y + 3}" rx="38" ry="16" fill="${INK}" opacity=".28"/>${placed(piece.type, piece.color, pieceSet, x - PIECE / 2, y - PIECE * 0.88, PIECE)}`
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}">`
    + `<path fill="#fffaf0" d="M${LEFT} ${MIDDLE}L${CX} ${FRONT}v${thickness}L${LEFT} ${MIDDLE + thickness}Z"/>`
    + `<path fill="#ecdcc0" d="M${W - LEFT} ${MIDDLE}L${CX} ${FRONT}v${thickness}L${W - LEFT} ${MIDDLE + thickness}Z"/>`
    + `${tiles}${pieces}${placed('p', 'w', pieceSet, 54, height - 107, 60)}</svg>`
}

const placed = (type: PieceSymbol, color: 'w' | 'b', set: PieceSetId, x: number, y: number, size: number) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}">${pieceSvg(type, color, set)}</svg>`

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo cargar un dibujo de la tarjeta.'))
    img.src = src
  })
}

async function drawCard(data: ShareCardData): Promise<HTMLCanvasElement> {
  const [scene, atlas] = await Promise.all([
    loadImage(`data:image/svg+xml,${encodeURIComponent(boardSvg(data))}`),
    data.run?.sprites.length ? loadImage('./items-atlas.png') : undefined,
    document.fonts.load(`700 40px ${FONT}`),
  ])
  const { height } = sizeFor(data.stats)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = BACKGROUND[data.tone]
  ctx.fillRect(0, 0, W, height)
  ctx.drawImage(scene, 0, 0, W, height)
  ctx.fillStyle = INK

  /** Escribe encogiendo la letra si no cabe y devuelve el ancho ocupado. */
  const write = (text: string, x: number, y: number, size: number, weight: number, room = W - 2 * x) => {
    ctx.font = `${weight} ${size}px ${FONT}`
    const width = ctx.measureText(text).width
    const fit = Math.min(1, room / width)
    if (fit < 1) ctx.font = `${weight} ${size * fit}px ${FONT}`
    ctx.fillText(text, x, y)
    return width * fit
  }

  const [first, second] = data.title.split('\n')
  if (second) {
    write(first, 56, 142, 124, 780)
    write(second, 56, 262, 124, 780)
  } else write(first, 56, 180, 165, 780)
  write(data.subtitle, 62, second ? 334 : 254, 46, 500)

  data.stats.slice(0, 2).forEach(({ value, label }, side) => {
    ctx.save()
    // Cada canto se inclina hacia la esquina delantera.
    if (side === 0) ctx.transform(1, SLOPE, 0, 1, LEFT + 36, MIDDLE + 112)
    else ctx.transform(1, -SLOPE, 0, 1, CX + 36, FRONT + 92)
    const width = write(value, 0, 0, 84, 780, 230)
    write(label, width + 22, 0, 44, 550, 180)
    ctx.restore()
  })

  write('ChessRun', 120, height - 60, 40, 700)
  if (data.run) {
    const sprites = data.run.sprites.slice(-MAX_SPRITES)
    const x0 = W - 56 - sprites.length * (SPRITE + 8)
    ctx.imageSmoothingEnabled = false
    sprites.forEach((sprite, i) => {
      const index = ITEM_SPRITES.indexOf(sprite)
      const cell = atlas!.width / ATLAS_COLS
      ctx.drawImage(atlas!, (index % ATLAS_COLS) * cell, Math.floor(index / ATLAS_COLS) * cell, cell, cell, x0 + i * (SPRITE + 8), height - 112, SPRITE, SPRITE)
    })
    ctx.textAlign = 'right'
    write(`Ronda ${data.run.round}`, sprites.length ? x0 - 16 : W - 56, height - 60, 40, 600, 200)
  }
  return canvas
}

/** Genera la tarjeta en local y la comparte o, si el navegador no puede, la descarga. */
export async function shareCard(data: ShareCardData): Promise<'shared' | 'downloaded'> {
  const canvas = await drawCard(data)
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
  if (!blob) throw new Error('No se pudo generar la imagen.')

  const file = new File([blob], 'chessrun.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: data.title.replace('\n', ' '), text: [data.subtitle, data.link].filter(Boolean).join('\n') })
    return 'shared'
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `chessrun-${new Date().toISOString().slice(0, 10)}.png`
  a.click()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
