import '@lichess-org/chessground/assets/chessground.base.css'
import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import { Chess, type Square } from 'chess.js'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { legalDests, uciParts } from '../lib/chess.ts'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import { installBoardPieces } from '../lib/pieces.ts'
import { useProfile } from '../store/profile.ts'
import { Piece } from './ui.tsx'

interface Props {
  fen: string
  /** FEN visual alternativa (p. ej. con Niebla ocultando piezas rivales). */
  displayFen?: string
  /** Casillas visibles si la maldición Niebla está activa. */
  visibleSquares?: Set<string>
  orientation: 'w' | 'b'
  lastMove?: string
  /** Si falta, el tablero es de solo lectura. */
  onMove?: (uci: string) => void
  /** Permite dejar un pre-move preparado mientras piensa el rival. */
  premoveColor?: 'w' | 'b'
  shapes?: DrawShape[]
  badge?: { square: string; cls: MoveClass }
  /** Casillas seleccionables para elegir objetivo de un poder de tablero. */
  selectableSquares?: Square[]
  onSelectSquare?: (sq: Square) => void
  /** Breve efecto visual sobre el tablero (brillante, poder, sinergia). */
  fx?: 'brilliant' | 'power' | null
}

const longColor = (c: 'w' | 'b') => (c === 'w' ? 'white' : 'black')

function badgeShape({ square, cls }: NonNullable<Props['badge']>): DrawShape {
  const { color, symbol } = CLASS_INFO[cls]
  return {
    orig: square as Key,
    customSvg: {
      center: 'orig',
      html: `<g><circle cx="86" cy="14" r="19" fill="#0005"/><circle cx="86" cy="12" r="19" fill="${color}"/><text x="86" y="21" text-anchor="middle" font-size="25" font-weight="800" fill="#fff" font-family="Gabarito Variable, sans-serif">${symbol}</text></g>`,
    },
  }
}

function shapesKey(shapes: DrawShape[], badge?: Props['badge']): string {
  let key = badge ? `${badge.square}:${badge.cls}` : ''
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i]
    key += `|${s.orig ?? ''}-${s.dest ?? ''}-${s.brush ?? ''}-${s.customSvg?.html ?? ''}`
  }
  return key
}

const FILES_W = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const RANKS_W = ['8', '7', '6', '5', '4', '3', '2', '1']

export const Board = memo(function Board({
  fen,
  displayFen,
  visibleSquares,
  orientation,
  lastMove,
  onMove,
  premoveColor,
  shapes = [],
  badge,
  selectableSquares,
  onSelectSquare,
  fx,
}: Props) {
  const pieceSet = useProfile((p) => p.pieceSet)
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const [submitted, setSubmitted] = useState(0)
  const chess = useMemo(() => new Chess(fen), [fen])
  const turn = chess.turn()
  const interactive = !!onMove
  const dests = useMemo(() => (interactive ? legalDests(chess) : new Map<Key, Key[]>()), [chess, interactive])
  const visualFen = displayFen ?? fen

  // Chessground ya ha movido la pieza por su cuenta. Si la pantalla rechaza la jugada, la FEN no cambia,
  // así que el contador fuerza a repintar la posición y a devolver las jugadas legales.
  const submit = (uci: string) => {
    onMove?.(uci)
    setSubmitted((n) => n + 1)
  }

  // Chessground guarda el callback una sola vez; el ref le da siempre las props actuales.
  const onUserMove = useRef<(from: string, to: string) => void>(() => {})
  onUserMove.current = (from, to) => {
    // Chessground solo permite jugadas legales: un peón que llega a fila 1 u 8 siempre corona.
    const piece = chess.get(from as Square)
    const promotes = piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
    if (promotes) setPromotion({ from, to })
    else submit(from + to)
  }

  useEffect(() => {
    installBoardPieces(pieceSet)
  }, [pieceSet])

  useEffect(() => {
    api.current = Chessground(host.current!, {
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 },
      movable: { free: false, events: { after: (from, to) => onUserMove.current(from, to) } },
      premovable: { enabled: true, showDests: true, castle: true },
      drawable: { enabled: true, eraseOnMovablePieceClick: true },
      draggable: { showGhost: true },
      highlight: { lastMove: true, check: true },
    })
    return () => api.current?.destroy()
  }, [])

  const drawn = shapesKey(shapes, badge)
  useEffect(() => {
    const last = lastMove ? uciParts(lastMove) : null
    const movableColor = interactive ? longColor(turn) : premoveColor ? longColor(premoveColor) : undefined
    api.current?.set({
      fen: visualFen,
      orientation: longColor(orientation),
      turnColor: longColor(turn),
      check: chess.inCheck(),
      lastMove: last && (!visibleSquares || visibleSquares.has(last.to)) ? [last.from, last.to] : [],
      movable: {
        color: movableColor,
        dests,
      },
      premovable: { enabled: !!premoveColor },
      drawable: { autoShapes: badge ? [...shapes, badgeShape(badge)] : shapes },
    })
    if (interactive && premoveColor && turn === premoveColor) {
      api.current?.playPremove()
    }
    setPromotion(null)
    // `drawn` resume shapes y badge, que cambian de identidad en cada render.
  }, [fen, visualFen, visibleSquares, orientation, lastMove, interactive, premoveColor, drawn, dests, submitted])

  const promote = (piece: string | null) => {
    if (piece && promotion) submit(promotion.from + promotion.to + piece)
    else api.current?.set({ fen: visualFen, turnColor: longColor(turn), movable: { color: longColor(turn), dests } })
    setPromotion(null)
  }

  const fogFiles = orientation === 'w' ? FILES_W : [...FILES_W].reverse()
  const fogRanks = orientation === 'w' ? RANKS_W : [...RANKS_W].reverse()

  const selectableSet = useMemo(() => (selectableSquares?.length ? new Set<string>(selectableSquares) : null), [selectableSquares])

  return (
    <div className={`board${fx ? ` board-fx-${fx}` : ''}`}>
      <div ref={host} className="board-host" />
      {visibleSquares && (
        <div className="fog-grid" aria-hidden="true">
          {fogRanks.map((r) =>
            fogFiles.map((f) => {
              const sq = `${f}${r}`
              return <i key={sq} className={visibleSquares.has(sq) ? undefined : 'fogged'} />
            }),
          )}
        </div>
      )}
      {selectableSet && onSelectSquare && (
        <div className="target-grid" role="group" aria-label="Elige casilla objetivo">
          {fogRanks.map((r) =>
            fogFiles.map((f) => {
              const sq = `${f}${r}` as Square
              const valid = selectableSet.has(sq)
              return valid ? (
                <button key={sq} type="button" className="target-sq" aria-label={`Casilla ${sq}`} onClick={() => onSelectSquare(sq)} />
              ) : (
                <span key={sq} className="target-dim" />
              )
            }),
          )}
        </div>
      )}
      {promotion && (
        <div className="promotion" onClick={() => promote(null)}>
          <div className="promotion-choices" role="group" aria-label="Elige pieza">
            {(['q', 'n', 'r', 'b'] as const).map((p, i) => (
              <button key={p} autoFocus={i === 0} aria-label={['Dama', 'Caballo', 'Torre', 'Alfil'][i]}
                onClick={(e) => { e.stopPropagation(); promote(p) }}>
                <Piece type={p} color={turn} size={60} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
})
