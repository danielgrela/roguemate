import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { legalDests, uciParts } from '../lib/chess.ts'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import { Piece } from './ui.tsx'

interface Props {
  fen: string
  orientation: 'w' | 'b'
  lastMove?: string
  /** Si falta, el tablero es de solo lectura. */
  onMove?: (uci: string) => void
  shapes?: DrawShape[]
  badge?: { square: string; cls: MoveClass }
}

const longColor = (c: 'w' | 'b') => (c === 'w' ? 'white' : 'black')

function badgeShape({ square, cls }: NonNullable<Props['badge']>): DrawShape {
  const { color, symbol } = CLASS_INFO[cls]
  return {
    orig: square as Key,
    customSvg: {
      center: 'orig',
      html: `<g><circle cx="86" cy="14" r="19" fill="#0005"/><circle cx="86" cy="12" r="19" fill="${color}"/><text x="86" y="21" text-anchor="middle" font-size="25" font-weight="800" fill="#fff" font-family="Bricolage Grotesque Variable, sans-serif">${symbol}</text></g>`,
    },
  }
}

export function Board({ fen, orientation, lastMove, onMove, shapes = [], badge }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const chess = useMemo(() => new Chess(fen), [fen])
  const turn = chess.turn()

  // Chessground guarda el callback una sola vez; el ref le da siempre las props actuales.
  const onUserMove = useRef<(from: string, to: string) => void>(() => {})
  onUserMove.current = (from, to) => {
    const promotes = chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion)
    if (promotes) setPromotion({ from, to })
    else onMove?.(from + to)
  }

  useEffect(() => {
    api.current = Chessground(host.current!, {
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 },
      movable: { free: false, events: { after: (from, to) => onUserMove.current(from, to) } },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      highlight: { lastMove: true, check: true },
    })
    return () => api.current?.destroy()
  }, [])

  const drawn = JSON.stringify([shapes, badge])
  const interactive = !!onMove
  useEffect(() => {
    const last = lastMove ? uciParts(lastMove) : null
    api.current?.set({
      fen,
      orientation: longColor(orientation),
      turnColor: longColor(turn),
      check: chess.inCheck(),
      lastMove: last ? [last.from, last.to] : [],
      movable: {
        color: interactive ? longColor(turn) : undefined,
        dests: interactive ? legalDests(chess) : new Map(),
      },
      drawable: { autoShapes: badge ? [...shapes, badgeShape(badge)] : shapes },
    })
    setPromotion(null)
    // `drawn` resume shapes y badge, que cambian de identidad en cada render.
  }, [fen, orientation, lastMove, interactive, drawn])

  const promote = (piece: string | null) => {
    if (piece && promotion) onMove?.(promotion.from + promotion.to + piece)
    else api.current?.set({ fen, turnColor: longColor(turn), movable: { color: longColor(turn), dests: legalDests(chess) } })
    setPromotion(null)
  }

  return (
    <div className="board">
      <div ref={host} className="board-host" />
      {promotion && (
        <div className="promotion" onClick={() => promote(null)}>
          <div className="promotion-choices" role="group" aria-label="Elige pieza">
            {(['q', 'n', 'r', 'b'] as const).map((p, i) => (
              <button key={p} autoFocus={i === 0} aria-label={['Dama', 'Caballo', 'Torre', 'Alfil'][i]}
                onClick={(e) => { e.stopPropagation(); promote(p) }}>
                <Piece type={p} color={turn} size={56} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
