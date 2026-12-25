import type { DrawShape } from '@lichess-org/chessground/draw'
import { Chess } from 'chess.js'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { MoveList } from '../components/MoveList.tsx'
import { ClassBadge, EvalBar, Fold } from '../components/ui.tsx'
import { figurine, formatScore, isFenMove, isSpecialMove, PASS_MOVE, sanLine, sanOf, toPgn, toWhite, uciParts } from '../lib/chess.ts'
import { BAD_CLASSES, CLASS_INFO, CLASS_ORDER, gameAccuracy, winPercent } from '../lib/classify.ts'
import { explainMove } from '../lib/coach.ts'
import { analyst } from '../lib/engine.ts'
import { classLabel } from '../lib/i18n.ts'
import { positions, reviewGame } from '../lib/review.ts'
import { START_FEN } from '../lib/rogue.ts'
import { go } from '../lib/router.ts'
import { shareCard } from '../lib/shareCard.ts'
import { challengeUrl } from '../lib/shareLink.ts'
import type { Analysis } from '../lib/uci.ts'
import { useI18n } from '../lib/useI18n.ts'
import { buildConfig, useGame } from '../store/game.ts'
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
        <polygon points={`0,100 ${line} 100,100`} className="graph-white" />
        <line x1="0" x2="100" y1="50" y2="50" className="graph-mid" />
        {current >= 0 && <line x1={x(current)} x2={x(current)} y1="0" y2="100" className="graph-now" />}
      </svg>
      {review.map((m, i) => (['brillante', 'genial', ...BAD_CLASSES] as string[]).includes(m.cls) && (
        <i key={i} style={{ left: `${x(i)}%`, top: `${100 - m.white}%`, background: CLASS_INFO[m.cls].color }} />
      ))}
    </div>
  )
}

const sideAt = (fens: string[], i: number) => (fens[i]?.split(' ')[1] === 'b' ? 'b' : 'w')

const Accuracy = memo(function Accuracy({ game, review, fens }: { game: SavedGame; review: MoveReview[]; fens: string[] }) {
  const { t } = useI18n()
  const of = (c: 'w' | 'b') =>
    gameAccuracy(review.filter((_, i) => !isSpecialMove(game.moves[i]) && sideAt(fens, i) === c).map((m) => m.loss))
  const text = (n: number | null) => (n === null ? '–' : Math.round(n))
  return (
    <dl className="accuracy">
      {([[game.white, of('w')], [game.black, of('b')]] as const).map(([name, n], i) => (
        <div key={i}><dt>{name}</dt><dd>{text(n)}</dd></div>
      ))}
      <span>{t('review.accuracy')}</span>
    </dl>
  )
})

const Counts = memo(function Counts({ game, review, fens }: { game: SavedGame; review: MoveReview[]; fens: string[] }) {
  const { lang, t } = useI18n()
  const count = (cls: string, c: 'w' | 'b') =>
    review.filter((m, i) => !isSpecialMove(game.moves[i]) && m.cls === cls && sideAt(fens, i) === c).length
  return (
    <table className="counts">
      <thead><tr><th scope="col"><span className="sr-only">{t('review.type')}</span></th><th scope="col">{t('common.white')}</th><th scope="col">{t('common.black')}</th></tr></thead>
      <tbody>
        {CLASS_ORDER.filter((c) => review.some((m, i) => !isSpecialMove(game.moves[i]) && m.cls === c)).map((c) => (
          <tr key={c}><th scope="row"><ClassBadge cls={c} /> {classLabel(lang, c, CLASS_INFO[c].label)}</th><td>{count(c, 'w')}</td><td>{count(c, 'b')}</td></tr>
        ))}
      </tbody>
    </table>
  )
})

function ReviewGame({ game }: { game: SavedGame }) {
  const { lang, t } = useI18n()
  const { saveReview, deleteGame, settings } = useProfile(
    useShallow((p) => ({ saveReview: p.saveReview, deleteGame: p.deleteGame, settings: p.settings })),
  )
  const { fens, sans } = useMemo(() => positions(game), [game.id])
  const [index, setIndex] = useState(game.moves.length ? 0 : -1)
  const [variation, setVariation] = useState<string[]>([])
  const [flipped, setFlipped] = useState(game.playerColor === 'b')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [live, setLive] = useState<Analysis | null>(null)
  const [copied, setCopied] = useState(false)
  const [sharedLink, setSharedLink] = useState(false)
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

  const select = useCallback((i: number) => {
    setVariation([])
    setIndex(Math.max(-1, Math.min(game.moves.length - 1, i)))
  }, [game.moves.length])
  const selectRef = useRef(select)
  selectRef.current = select
  const indexRef = useRef(index)
  indexRef.current = index
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFlipped((v) => !v)
        return
      }
      const to = { ArrowLeft: indexRef.current - 1, ArrowRight: indexRef.current + 1, Home: -1, End: Infinity }[e.key]
      if (to === undefined) return
      e.preventDefault()
      selectRef.current(to)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const { fen, variationSans } = useMemo(() => {
    if (!variation.length) return { fen: fens[index + 1], variationSans: [] as string[] }
    const out: string[] = []
    const chess = new Chess(fens[index + 1])
    for (const uci of variation) out.push(chess.move(uciParts(uci)).san)
    return { fen: chess.fen(), variationSans: out }
  }, [fens, index, variation])
  const exploring = variation.length > 0
  const reviewClasses = useMemo(() => review?.map((m) => m.cls), [review])
  const handleMove = useCallback((uci: string) => setVariation((v) => [...v, uci]), [])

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

  const isPass = index >= 0 && game.moves[index] === PASS_MOVE
  const isFen = index >= 0 && isFenMove(game.moves[index])
  const isSpecial = isPass || isFen
  const move = !exploring && index >= 0 && !isSpecial ? review?.[index] : undefined
  const liveScore = live && toWhite(live.lines[0], fen)
  const score = liveScore ?? move?.score ?? { cp: 0 }
  const liveWin = live && winPercent(live.lines[0])
  const white = liveWin !== null ? (fen.split(' ')[1] === 'w' ? liveWin : 100 - liveWin) : (move?.white ?? 50)

  const shapes: DrawShape[] = []
  if (exploring || index === -1) {
    const best = live?.lines[0].pv[0]
    if (best) shapes.push({ orig: uciParts(best).from, dest: uciParts(best).to, brush: 'green' })
  } else if (move && move.best && move.best !== game.moves[index]) {
    shapes.push({ orig: uciParts(move.best).from, dest: uciParts(move.best).to, brush: 'green' })
  }
  const showBetter = move && move.best && move.best !== game.moves[index] && !['libro', 'excelente', 'buena'].includes(move.cls)
  const explanation = useMemo(
    () =>
      move && index >= 0 && !isSpecial
        ? explainMove({
            beforeFen: fens[index],
            playedUci: game.moves[index],
            bestUci: move.best,
            cls: move.cls,
            loss: move.loss,
            scoreAfter: move.score,
          })
        : null,
    [move, index, isSpecial, fens, game.moves],
  )
  const boardLastMove = variation.at(-1) ?? (isSpecial ? undefined : game.moves[index])

  const copyPgn = async () => {
    await navigator.clipboard.writeText(toPgn(game, START_FEN))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const shareChallenge = async () => {
    const shareFen = move && index >= 0 ? fens[index] : fen
    const best = move?.best || live?.lines[0]?.pv[0]
    const url = challengeUrl({
      fen: shareFen,
      best,
      title: game.opening ? `Reto · ${game.opening}` : '¿Encuentras la mejor jugada?',
      elo: game.rivalElo,
    })
    // Se copia siempre: muchas aplicaciones descartan el texto cuando reciben una imagen.
    await navigator.clipboard.writeText(url)
    setSharedLink(true)
    setTimeout(() => setSharedLink(false), 2000)
    const previous = move && index >= 0 ? game.moves[index - 1] : boardLastMove
    const turn = shareFen.split(' ')[1] === 'b' ? 'b' : 'w'
    const css = getComputedStyle(document.documentElement)
    try {
      await shareCard({
        tone: 'challenge',
        title: best ? '¿Encuentras\nla mejor jugada?' : '¿Cómo seguirías\ntú la partida?',
        subtitle: turn === 'w' ? 'Juegan blancas' : 'Juegan negras',
        fen: shareFen,
        orientation: turn,
        lastMove: previous && !isSpecialMove(previous) ? uciParts(previous) : undefined,
        stats: [],
        pieceSet: useProfile.getState().pieceSet,
        board: { light: css.getPropertyValue('--board-light'), dark: css.getPropertyValue('--board-dark') },
        link: url,
      })
    } catch {
      // Cerrar el menú de compartir también acaba aquí; el enlace ya está copiado.
    }
  }

  const practiceHere = () => {
    const profile = useProfile.getState()
    const rating = (game.timeControl && profile.ratings[game.timeControl]) ?? profile.rating
    const turnColor = (fen.split(' ')[1] === 'b' ? 'b' : 'w') as 'w' | 'b'
    const config = buildConfig({
      mode: 'free',
      rival: { name: 'Práctica', piece: 'q', elo: game.rivalElo ?? rating, mods: [] },
      color: turnColor,
      customFen: fen,
    })
    useGame.getState().start(config)
    go('partida')
  }

  return (
    <div className="review">
      <section className="review-board">
        <header className="game-top">
          <button className="round" aria-label={t('common.back')} onClick={() => go('perfil')}><Icon name="left" /></button>
          <p className="rival-name"><span><strong>{game.white}</strong> – <strong>{game.black}</strong></span></p>
        </header>
        <EvalBar white={white} label={formatScore(score)} flipped={flipped} />
        <Board fen={fen} orientation={flipped ? 'b' : 'w'} lastMove={boardLastMove}
          onMove={handleMove} shapes={shapes}
          badge={move ? { square: uciParts(game.moves[index]).to, cls: move.cls } : undefined} />
      </section>

      <aside className="review-side">
        {error && <p role="alert">{error}</p>}
        <div className="coach">
          {exploring ? (
            <>
              <p>{variationSans.map(figurine).join(' ')}</p>
              <button className="link" onClick={() => setVariation([])}>{t('review.backToGame')}</button>
            </>
          ) : isPass ? (
            <p><strong>{lang === 'en' ? 'Skipped turn.' : 'Salto de turno.'}</strong></p>
          ) : isFen ? (
            <p><strong>{lang === 'en' ? 'Item used.' : 'Objeto usado.'}</strong></p>
          ) : move ? (
            <>
              <p>
                <ClassBadge cls={move.cls} /> <strong>{figurine(sans[index])}</strong> {lang === 'en' ? classLabel(lang, move.cls, CLASS_INFO[move.cls].label) : CLASS_INFO[move.cls].phrase}.
                {showBetter && <> {t('review.betterWas', { move: '' })} <strong>{figurine(sanOf(fens[index], move.best))}</strong>.</>}
              </p>
              {explanation && <p className="coach-why">{explanation}</p>}
            </>
          ) : review || !game.moves.length ? (
            <p>{lang === 'en' ? 'Move pieces to explore.' : 'Mueve piezas para explorar.'}</p>
          ) : !error && (
            <label>{t('review.analyzing', { pct: Math.round(progress * 100) })}<progress value={progress} /></label>
          )}
        </div>

        {game.moves.length > 0 && (
          <div className="stepper">
            <button className="round" aria-label={t('keys.prevNext')} disabled={index < 0 && !exploring} onClick={() => select(exploring ? index : index - 1)}><Icon name="left" /></button>
            {review ? <EvalGraph review={review} current={index} onSelect={select} /> : <span />}
            <button className="round" aria-label={t('keys.prevNext')} disabled={index >= game.moves.length - 1} onClick={() => select(index + 1)}><Icon name="right" /></button>
          </div>
        )}
        {review && <Accuracy game={game} review={review} fens={fens} />}

        <Fold title={lang === 'en' ? 'Details' : 'Detalles'}>
          {game.opening && <p>{game.opening}</p>}
          {game.moves.length > 0 && <MoveList sans={sans} blackStarts={blackStarts} classes={reviewClasses} current={index} onSelect={select} />}
          {ready && (
            <ul className="lines" aria-label="Stockfish">
              {live?.lines.filter((l) => l.pv.length).map((l, i) => (
                <li key={i}><strong>{formatScore(toWhite(l, fen))}</strong> {sanLine(fen, l.pv).map(figurine).join(' ')}</li>
              )) ?? <li>{t('common.loading')}</li>}
            </ul>
          )}
          {review && <Counts game={game} review={review} fens={fens} />}
          <div className="row">
            <button className="btn primary" onClick={practiceHere}>{t('review.playFromHere')}</button>
            <button className="btn" onClick={() => void shareChallenge()}>{sharedLink ? t('common.copied') : t('review.shareChallenge')}</button>
            <button className="btn" onClick={() => setFlipped(!flipped)}>{t('game.flip')}</button>
            {game.moves.length > 0 && <button className="btn" onClick={() => void copyPgn()}>{copied ? t('common.copied') : t('review.copyPgn')}</button>}
          </div>
          <button className="link" onClick={() => { go('perfil'); deleteGame(game.id) }}>{t('review.delete')}</button>
        </Fold>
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
      <button className="btn primary" onClick={() => go('perfil')}>Ir al perfil</button>
    </div>
  )
}
