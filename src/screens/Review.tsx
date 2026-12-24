import type { DrawShape } from '@lichess-org/chessground/draw'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Board } from '../components/Board.tsx'
import { MoveList } from '../components/MoveList.tsx'
import { ClassBadge, EvalBar } from '../components/ui.tsx'
import { figurine, formatScore, sanLine, sanOf, toPgn, toWhite, uciParts } from '../lib/chess.ts'
import { BAD_CLASSES, CLASS_INFO, CLASS_ORDER, gameAccuracy, winPercent } from '../lib/classify.ts'
import { analyst } from '../lib/engine.ts'
import { positions, reviewGame } from '../lib/review.ts'
import { START_FEN } from '../lib/rogue.ts'
import { go } from '../lib/router.ts'
import type { Analysis } from '../lib/uci.ts'
import { useProfile, type MoveReview, type SavedGame } from '../store/profile.ts'

function EvalGraph({ review, current, onSelect }: { review: MoveReview[]; current: number; onSelect: (i: number) => void }) {
  const x = (i: number) => (review.length < 2 ? 0 : (i / (review.length - 1)) * 100)
  const line = review.map((m, i) => `${x(i)},${100 - m.white}`).join(' ')
  const pick = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((e.clientX - box.left) / box.width) * (review.length - 1)))
  }
  return (
    <div className="graph">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" onClick={pick} role="img" aria-label="Evolución de la ventaja">
        <polygon points={`0,100 ${line} 100,100`} fill="#e8e6e3" />
        <line x1="0" x2="100" y1="50" y2="50" className="graph-mid" />
        {current >= 0 && <line x1={x(current)} x2={x(current)} y1="0" y2="100" className="graph-now" />}
      </svg>
      {review.map((m, i) => (['brillante', 'genial', ...BAD_CLASSES] as string[]).includes(m.cls) && (
        <i key={i} style={{ left: `${x(i)}%`, top: `${100 - m.white}%`, background: CLASS_INFO[m.cls].color }} />
      ))}
    </div>
  )
}

function Summary({ game, review, blackStarts }: { game: SavedGame; review: MoveReview[]; blackStarts: boolean }) {
  const side = (i: number) => ((i + (blackStarts ? 1 : 0)) % 2 === 0 ? 'w' : 'b')
  const of = (c: 'w' | 'b') => review.filter((_, i) => side(i) === c)
  const [white, black] = [of('w'), of('b')]
  const accuracy = (r: MoveReview[]) => gameAccuracy(r.map((m) => m.loss))?.toLocaleString('es-ES', { maximumFractionDigits: 1 }) ?? '–'
  return (
    <table className="summary">
      <thead><tr><th scope="col" className="sr-only">Tipo</th><th scope="col">{game.white}</th><th /><th scope="col">{game.black}</th></tr></thead>
      <tbody>
        <tr className="accuracy"><th scope="row">Precisión</th><td>{accuracy(white)}</td><td /><td>{accuracy(black)}</td></tr>
        {CLASS_ORDER.map((c) => {
          const [w, b] = [white, black].map((r) => r.filter((m) => m.cls === c).length)
          if (!w && !b) return null
          return <tr key={c}><th scope="row">{CLASS_INFO[c].label}</th><td style={{ color: CLASS_INFO[c].color }}>{w}</td><td><ClassBadge cls={c} /></td><td style={{ color: CLASS_INFO[c].color }}>{b}</td></tr>
        })}
      </tbody>
    </table>
  )
}

function ReviewGame({ game }: { game: SavedGame }) {
  const { saveReview, settings } = useProfile()
  const { fens, sans } = useMemo(() => positions(game), [game.id])
  const [index, setIndex] = useState(game.moves.length ? 0 : -1)
  const [variation, setVariation] = useState<string[]>([])
  const [flipped, setFlipped] = useState(game.playerColor === 'b')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [live, setLive] = useState<Analysis | null>(null)
  const [copied, setCopied] = useState(false)
  const review = game.review?.moves
  const blackStarts = fens[0].split(' ')[1] === 'b'

  useEffect(() => {
    if (game.review || !game.moves.length) return
    const abort = new AbortController()
    reviewGame(game, settings.reviewDepth, (done, total) => setProgress(done / total), abort.signal)
      .then((moves) => saveReview(game.id, { depth: settings.reviewDepth, moves }))
      .catch((e: Error) => !abort.signal.aborted && setError(e.message))
    return () => abort.abort()
  }, [game.id])

  const select = (i: number) => {
    setVariation([])
    setIndex(Math.max(-1, Math.min(game.moves.length - 1, i)))
  }
  const selectRef = useRef(select)
  selectRef.current = select
  const indexRef = useRef(index)
  indexRef.current = index
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return
      const to = { ArrowLeft: indexRef.current - 1, ArrowRight: indexRef.current + 1, Home: -1, End: Infinity }[e.key]
      if (to === undefined) return
      e.preventDefault()
      selectRef.current(to)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const variationSans: string[] = []
  const chess = new Chess(fens[index + 1])
  for (const uci of variation) variationSans.push(chess.move(uciParts(uci)).san)
  const fen = chess.fen()
  const exploring = variation.length > 0

  // El análisis en vivo espera a que acabe la revisión: comparten motor.
  const ready = !!review || !game.moves.length
  useEffect(() => {
    setLive(null)
    if (!ready) return
    const abort = new AbortController()
    analyst().analyze(fen, { depth: 18, movetime: 2500, multipv: 3 }, abort.signal)
      .then((a) => !abort.signal.aborted && setLive(a))
      .catch((e: Error) => !abort.signal.aborted && setError(e.message))
    return () => abort.abort()
  }, [fen, ready])

  const move = !exploring && index >= 0 ? review?.[index] : undefined
  const liveScore = live && toWhite(live.lines[0], fen)
  const score = liveScore ?? move?.score ?? { cp: 0 }
  const liveWin = live && winPercent(live.lines[0])
  const white = liveWin !== null ? (fen.split(' ')[1] === 'w' ? liveWin : 100 - liveWin) : (move?.white ?? 50)

  const shapes: DrawShape[] = []
  if (exploring || index === -1) {
    const best = live?.lines[0].pv[0]
    if (best) shapes.push({ orig: uciParts(best).from, dest: uciParts(best).to, brush: 'green' })
  } else if (move && move.best !== game.moves[index]) {
    shapes.push({ orig: uciParts(move.best).from, dest: uciParts(move.best).to, brush: 'green' })
  }
  const showBetter = move && move.best !== game.moves[index] && !['libro', 'excelente', 'buena'].includes(move.cls)

  const copyPgn = async () => {
    await navigator.clipboard.writeText(toPgn(game, START_FEN))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="table">
      <div className="table-board">
        <div className="strip"><strong>{flipped ? game.white : game.black}</strong></div>
        <div className="board-row">
          <EvalBar white={white} label={formatScore(score)} flipped={flipped} />
          <Board fen={fen} orientation={flipped ? 'b' : 'w'} lastMove={variation.at(-1) ?? game.moves[index]}
            onMove={(uci) => setVariation([...variation, uci])} shapes={shapes}
            badge={move ? { square: uciParts(game.moves[index]).to, cls: move.cls } : undefined} />
        </div>
        <div className="strip"><strong>{flipped ? game.black : game.white}</strong></div>
      </div>
      <aside className="panel">
        {game.moves.length > 0 && (
          <div className="nav-moves">
            <button className="btn" aria-label="Al principio" onClick={() => select(-1)}>«</button>
            <button className="btn" aria-label="Jugada anterior" onClick={() => select(exploring ? index : index - 1)}>‹</button>
            <button className="btn" aria-label="Jugada siguiente" onClick={() => select(index + 1)}>›</button>
            <button className="btn" aria-label="Al final" onClick={() => select(Infinity)}>»</button>
          </div>
        )}
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="coach">
          {exploring ? (
            <>
              <p>Tu variante: {variationSans.map(figurine).join(' ')}</p>
              <button className="btn" onClick={() => setVariation([])}>Volver a la partida</button>
            </>
          ) : move ? (
            <p>
              <ClassBadge cls={move.cls} /> <strong>{figurine(sans[index])}</strong> {CLASS_INFO[move.cls].phrase}.
              {showBetter && <> Lo mejor era <strong>{figurine(sanOf(fens[index], move.best))}</strong>.</>}
            </p>
          ) : review || !game.moves.length ? (
            <p>Mueve cualquier pieza para probar tus propias ideas.</p>
          ) : !error && (
            <label>Analizando la partida… {Math.round(progress * 100)} %<progress value={progress} /></label>
          )}
        </div>
        {ready && (
          <ul className="lines">
            {live?.lines.filter((l) => l.pv.length).map((l, i) => (
              <li key={i}><strong>{formatScore(toWhite(l, fen))}</strong> {sanLine(fen, l.pv).map(figurine).join(' ')}</li>
            )) ?? <li className="muted">Calculando…</li>}
          </ul>
        )}
        {review && <EvalGraph review={review} current={index} onSelect={select} />}
        {game.opening && <p className="opening">{game.opening}</p>}
        {game.moves.length > 0 && <MoveList sans={sans} blackStarts={blackStarts} classes={review?.map((m) => m.cls)} current={index} onSelect={select} />}
        {review && <Summary game={game} review={review} blackStarts={blackStarts} />}
        <div className="actions">
          <button className="btn" onClick={() => setFlipped(!flipped)}>Girar tablero</button>
          {game.moves.length > 0 && <button className="btn" onClick={() => void copyPgn()}>{copied ? 'PGN copiado' : 'Copiar PGN'}</button>}
        </div>
      </aside>
    </div>
  )
}

export function ReviewScreen({ id }: { id?: string }) {
  const game = useProfile((p) => p.games.find((g) => g.id === id))
  if (game) return <ReviewGame key={game.id} game={game} />
  return (
    <div className="empty">
      <p>Esa partida ya no está guardada.</p>
      <button className="btn primary" onClick={() => go('partidas')}>Ver partidas</button>
    </div>
  )
}
