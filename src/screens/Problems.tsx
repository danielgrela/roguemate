import { Chess } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { EloChart } from '../components/EloChart.tsx'
import { Icon } from '../components/Icon.tsx'
import { activeTab, Panes, type SectionProps } from '../components/Pager.tsx'
import { Tower } from '../components/Tower.tsx'
import { Fold, Piece, Points, Tabs } from '../components/ui.tsx'
import { figurine, replay, sanOf, uciParts } from '../lib/chess.ts'
import { problemThemeLabel, type I18nKey } from '../lib/i18n.ts'
import type { ProblemTab } from '../lib/pages.ts'
import { pickDailyProblem, pickProblem, resolveProblem, type Problem, type ProblemEntry } from '../lib/problems.ts'
import { THEMES } from '../lib/rogue.ts'
import { dailyDateKey } from '../lib/roguelike.ts'
import { shareCard, type ShareCardData } from '../lib/shareCard.ts'
import { copyLink, DAILY_URL, problemUrl } from '../lib/shareLink.ts'
import { play } from '../lib/sound.ts'
import { useI18n } from '../lib/useI18n.ts'
import { PROBLEMS } from '../problems/index.ts'
import { currentStreak, PROBLEM_POINTS, problemElo, useProfile } from '../store/profile.ts'

type Phase = 'play' | 'wrong' | 'right' | 'shown'

/** Resuelve la siguiente línea del banco; si alguna tiene jugadas imposibles, la salta. */
function nextProblem(): { problem: Problem; repeated: boolean } | undefined {
  const profile = useProfile.getState()
  const { seen, repeats } = profile.problems
  let bank = PROBLEMS
  for (;;) {
    const pick = pickProblem(bank, problemElo(profile), seen, seen.length + repeats)
    if (!pick) return undefined
    try {
      return { problem: resolveProblem(pick.entry), repeated: pick.repeated }
    } catch (e) {
      console.warn(`Problema con errores: ${pick.entry.fen}`, e)
      bank = bank.filter((p) => p !== pick.entry)
    }
  }
}

function dailyProblemFor(date: string): Problem | undefined {
  let bank = PROBLEMS
  for (;;) {
    const entry = pickDailyProblem(bank, date)
    if (!entry) return undefined
    try {
      return resolveProblem(entry)
    } catch (e) {
      console.warn(`Problema diario con errores: ${entry.fen}`, e)
      bank = bank.filter((p) => p !== entry)
    }
  }
}

function useProblemKeys(active: boolean, handlers: { onNext?: () => void; onRetry?: () => void; onShow?: () => void }) {
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      const key = e.key.toLowerCase()
      if (e.key === 'Enter' && ref.current.onNext) {
        e.preventDefault()
        ref.current.onNext()
      } else if (key === 'r' && ref.current.onRetry) {
        e.preventDefault()
        ref.current.onRetry()
      } else if (key === 's' && ref.current.onShow) {
        e.preventDefault()
        ref.current.onShow()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [active])
}

interface TabBarProps {
  tab: ProblemTab
  onTab: (tab: ProblemTab) => void
}

type ShareState = '' | 'shared' | 'downloaded' | 'copied'

/** Comparte la posición de salida, sin pistas de la solución, junto con el enlace. */
async function shareProblem(
  problem: Problem,
  card: Pick<ShareCardData, 'tone' | 'title' | 'subtitle' | 'stats'> & { link: string },
): Promise<ShareState> {
  const { pieceSet, theme } = useProfile.getState()
  const setup = problem.rivalFirst ? problem.moves.slice(0, 1) : []
  const board = THEMES.find((x) => x.id === theme) ?? THEMES[0]
  // Se copia siempre: muchas aplicaciones descartan el texto cuando reciben una imagen.
  const copied = await copyLink(card.link)
  try {
    const res = await shareCard({
      ...card,
      fen: replay(problem.fen, setup).fen(),
      orientation: problem.color,
      lastMove: setup.length ? uciParts(setup[0]) : undefined,
      pieceSet,
      board: { light: board.light, dark: board.dark },
    })
    return res === 'downloaded' && copied ? 'copied' : res
  } catch {
    // Cerrar el menú de compartir también acaba aquí.
    return ''
  }
}

const shareLabel = (state: ShareState, idle: I18nKey): I18nKey =>
  state === 'shared' ? 'common.shared' : state === 'copied' ? 'common.savedLink' : state === 'downloaded' ? 'common.saved' : idle

/** Por qué se juega un problema que no toca: ninguno de los dos queda registrado. */
type Extra = 'review' | 'shared'

interface SolverProps extends TabBarProps {
  problem: Problem
  repeated: boolean
  extra?: Extra
  onNext: () => void
  /** Sin definir cuando no hay más en esa dirección. */
  onOlder?: () => void
  onNewer?: () => void
  active: boolean
}

function Solver({ problem, repeated, extra, onNext, onOlder, onNewer, active, tab, onTab }: SolverProps) {
  const { lang, t } = useI18n()
  const { elo, streak, recordProblem } = useProfile(
    useShallow((p) => ({ elo: problemElo(p), streak: p.problems.streak, recordProblem: p.recordProblem })),
  )
  const { fen, moves, color, theme, mateIn } = problem
  const [phase, setPhase] = useState<Phase>('play')
  const [ply, setPly] = useState(0)
  /** Jugada fuera de la solución: un fallo o un mate distinto del previsto. */
  const [stray, setStray] = useState<string>()
  /** Primer resultado y cuánto ha movido el ELO; sin definir hasta que se decide. */
  const [result, setResult] = useState<{ solved: boolean; delta: number }>()
  const [shareState, setShareState] = useState<ShareState>('')
  const missed = useProfile((p) => p.problems.missed.includes(problem.id))

  const position = useMemo(() => replay(fen, moves.slice(0, ply)).fen(), [fen, moves, ply])
  const shownFen = useMemo(() => (stray ? replay(position, [stray]).fen() : position), [position, stray])
  const mine = position.split(' ')[1] === color
  const ended = ply >= moves.length
  const lastMove = stray ?? moves[ply - 1]

  const settle = (solved: boolean) => {
    if (!result) setResult({ solved, delta: extra ? 0 : recordProblem(problem, solved) })
  }

  useEffect(() => {
    if (ended || (phase !== 'shown' && (phase !== 'play' || mine))) return
    const tmr = setTimeout(() => {
      setPly(ply + 1)
      play('move')
    }, phase === 'shown' ? 750 : 450)
    return () => clearTimeout(tmr)
  }, [phase, ply, mine, ended])

  const onMove = (uci: string) => {
    const expected = uci === moves[ply]
    const chess = new Chess(position)
    chess.move(uciParts(uci))
    if (!expected && !chess.isCheckmate()) {
      play('warn')
      setStray(uci)
      setPhase('wrong')
      settle(false)
      return
    }
    if (expected) setPly(ply + 1)
    else setStray(uci)
    if (!expected || ply + 1 >= moves.length) {
      play('brilliant')
      setPhase('right')
      settle(true)
    } else play(chess.inCheck() ? 'check' : 'move')
  }

  const retry = useCallback(() => {
    setStray(undefined)
    setPhase('play')
  }, [])

  const giveUp = useCallback(() => {
    settle(false)
    setStray(undefined)
    setPhase('shown')
  }, [result, problem, extra])

  const { number } = problem
  const share = async (n: number) => {
    setShareState(await shareProblem(problem, {
      tone: 'challenge',
      title: t('problems.number', { n }),
      subtitle: t(color === 'w' ? 'problems.whiteToMove' : 'problems.blackToMove'),
      stats: [{ value: String(problem.rating), label: t('daily.shareStatDiff') }],
      link: problemUrl(n),
    }))
  }

  const delta = result?.delta
  const done = phase === 'right' || phase === 'shown'
  const clean = !!result?.solved && !repeated && !extra
  const firstMove = problem.rivalFirst ? 1 : 0
  const found = phase === 'right' ? mateIn : Math.ceil((ply - firstMove) / 2)

  useProblemKeys(active, {
    onNext: done ? onNext : undefined,
    onRetry: phase === 'wrong' ? retry : undefined,
    onShow: !done ? giveUp : undefined,
  })

  const tabItems = useMemo(
    () => [['free', t('tab.problems.free')], ['daily', t('tab.problems.daily')]] as const,
    [t],
  )

  return (
    <div className={`problem ${phase}`}>
      <Tower elo={elo} mood={result ? (result.solved ? 'up' : 'down') : undefined} />
      <header className="problem-head">
        <Tabs label={t('nav.problems')} tabs={tabItems} value={tab} onChange={onTab} />
        <div className="problem-nav">
          <button className="round" aria-label={t('problems.older')} disabled={!onOlder} onClick={onOlder}><Icon name="left" /></button>
          {number && <strong>#{number}</strong>}
          <button className="round" aria-label={t('problems.newer')} disabled={!onNewer} onClick={onNewer}><Icon name="right" /></button>
        </div>
        <p className="problem-elo">
          <strong>{elo}</strong> {t('common.elo')}
          {!!delta && <b className={delta > 0 ? 'up' : 'down'}>{delta > 0 ? `+${delta}` : `−${-delta}`}</b>}
        </p>
        <h1>
          {phase === 'right'
            ? t('problems.solved')
            : phase === 'wrong'
              ? t('problems.wrong')
              : phase === 'shown'
                ? t('problems.solution')
                : mateIn
                  ? t('problems.mateIn', { n: mateIn })
                  : t('problems.bestMove')}
        </h1>
        {mateIn > 1 && (
          <p className="problem-steps" role="img" aria-label={t('problems.of', { a: found, b: mateIn })}>
            {Array.from({ length: mateIn }, (_, i) => <i key={i} className={i < found ? 'on' : undefined} />)}
          </p>
        )}
        <p className="problem-text" aria-live="polite">
          {phase === 'play' && (
            <span className="problem-turn">
              <Piece type="k" color={color} size={34} />
              {color === 'w' ? t('problems.whiteToMove') : t('problems.blackToMove')}
            </span>
          )}
          {phase === 'play' && (extra === 'shared' ? t('problems.shared') : extra ? t(missed ? 'problems.reviewMissed' : 'problems.review') : result ? t('problems.keepLooking') : repeated && t('problems.repeated'))}
          {phase === 'wrong' && (
            <span>
              <strong>{figurine(sanOf(position, stray!))}</strong>{' '}
              {t('problems.wrongMove', { move: '' }).trim()}
            </span>
          )}
          {done && (
            <span>
              {t('problems.meta', { theme: problemThemeLabel(lang, theme), rating: problem.rating })}
              {clean && streak > 1 && ` ${t('problems.streak', { n: streak })}`}{' '}
              {clean && <Points value={PROBLEM_POINTS} />}
            </span>
          )}
        </p>
      </header>
      <div className="problem-sheet">
        <div className="problem-board" data-no-swipe>
          <Board
            fen={shownFen}
            orientation={color}
            lastMove={lastMove}
            onMove={phase === 'play' && mine && !ended ? onMove : undefined}
            badge={lastMove && (phase === 'right' || phase === 'wrong') ? { square: uciParts(lastMove).to, cls: phase === 'right' ? 'mejor' : 'error' } : undefined}
          />
        </div>
        <section className="problem-actions">
          <div className="row">
            {phase === 'wrong' && <button className="btn primary" onClick={retry}>{t('common.retry')}</button>}
            {done && <button className="btn primary big" onClick={onNext}>{t(extra ? 'problems.reviewBack' : 'common.next')}</button>}
            {!done && <button className="btn" onClick={giveUp}>{t('problems.showSolution')}</button>}
            {number && phase !== 'wrong' && <button className="btn" onClick={() => void share(number)}>{t(shareLabel(shareState, 'problems.share'))}</button>}
          </div>
          <Progress />
        </section>
      </div>
    </div>
  )
}

function DailySolver({ active, tab, onTab }: { active: boolean } & TabBarProps) {
  const { lang, t } = useI18n()
  const today = dailyDateKey()
  const problem = useMemo(() => dailyProblemFor(today), [today])
  const { dailyProblem, recordDailyProblem } = useProfile(
    useShallow((p) => ({
      dailyProblem: p.dailyProblem,
      recordDailyProblem: p.recordDailyProblem,
    })),
  )

  const alreadySolved = dailyProblem.solvedDates.includes(today)
  const [phase, setPhase] = useState<Phase>(alreadySolved ? 'right' : 'play')
  const [ply, setPly] = useState(alreadySolved && problem ? problem.moves.length : 0)
  const [stray, setStray] = useState<string>()
  const [shareState, setShareState] = useState<ShareState>('')

  const streak = currentStreak(dailyProblem.solvedDates, today)
  const attempts = dailyProblem.today?.date === today ? dailyProblem.today.attempts : 0

  const fen = problem?.fen ?? ''
  const moves = problem?.moves ?? []
  const color = problem?.color ?? 'w'
  const mateIn = problem?.mateIn ?? 0

  const position = useMemo(() => (problem ? replay(fen, moves.slice(0, ply)).fen() : ''), [problem, fen, moves, ply])
  const shownFen = useMemo(() => (stray ? replay(position, [stray]).fen() : position), [position, stray])
  const mine = position ? position.split(' ')[1] === color : false
  const ended = ply >= moves.length
  const lastMove = stray ?? moves[ply - 1]

  useEffect(() => {
    if (!problem || ended || (phase !== 'shown' && (phase !== 'play' || mine))) return
    const tmr = setTimeout(() => {
      setPly((p) => p + 1)
      play('move')
    }, phase === 'shown' ? 750 : 450)
    return () => clearTimeout(tmr)
  }, [problem, phase, ply, mine, ended])

  const onMove = (uci: string) => {
    if (!problem) return
    const expected = uci === moves[ply]
    const chess = new Chess(position)
    chess.move(uciParts(uci))
    if (!expected && !chess.isCheckmate()) {
      play('warn')
      setStray(uci)
      setPhase('wrong')
      recordDailyProblem(today, false)
      return
    }
    if (expected) setPly(ply + 1)
    else setStray(uci)
    if (!expected || ply + 1 >= moves.length) {
      play('brilliant')
      setPhase('right')
      recordDailyProblem(today, true)
    } else play(chess.inCheck() ? 'check' : 'move')
  }

  const retry = useCallback(() => {
    setStray(undefined)
    setPhase('play')
  }, [])

  const giveUp = useCallback(() => {
    setStray(undefined)
    setPhase('shown')
    recordDailyProblem(today, false)
  }, [recordDailyProblem, today])

  const done = phase === 'right' || phase === 'shown'

  useProblemKeys(active, {
    onRetry: phase === 'wrong' ? retry : undefined,
    onShow: !done ? giveUp : undefined,
  })

  const tabItems = useMemo(
    () => [['free', t('tab.problems.free')], ['daily', t('tab.problems.daily')]] as const,
    [t],
  )

  if (!problem) return <div className="page narrow"><p>{t('problems.empty')}</p></div>

  const shareDaily = async () => {
    const triesText = attempts <= 1 ? t('daily.attemptsOne') : t('daily.attemptsMany', { n: attempts })
    setShareState(await shareProblem(problem, {
      tone: phase === 'right' ? 'win' : 'challenge',
      title: t('daily.shareTitle'),
      subtitle: t('daily.shareSub', { date: today, attempts: triesText }),
      stats: [
        { value: String(streak), label: t('daily.shareStatStreak') },
        { value: String(problem.rating), label: t('daily.shareStatDiff') },
      ],
      link: DAILY_URL,
    }))
  }

  const firstMove = problem.rivalFirst ? 1 : 0
  const found = phase === 'right' ? mateIn : Math.ceil((ply - firstMove) / 2)

  return (
    <div className={`problem ${phase}`}>
      <Tower elo={problem.rating} mood={phase === 'right' ? 'up' : phase === 'wrong' ? 'down' : undefined} />
      <header className="problem-head">
        <Tabs label={t('nav.problems')} tabs={tabItems} value={tab} onChange={onTab} />
        <p className="problem-elo">
          <strong>{streak}</strong> {t('daily.streak')}
        </p>
        <h1>
          {phase === 'right'
            ? t('daily.done')
            : phase === 'wrong'
              ? t('problems.wrong')
              : phase === 'shown'
                ? t('problems.solution')
                : mateIn
                  ? t('problems.mateIn', { n: mateIn })
                  : t('daily.title')}
        </h1>
        {mateIn > 1 && (
          <p className="problem-steps" role="img" aria-label={t('problems.of', { a: found, b: mateIn })}>
            {Array.from({ length: mateIn }, (_, i) => <i key={i} className={i < found ? 'on' : undefined} />)}
          </p>
        )}
        <p className="problem-text" aria-live="polite">
          {phase === 'play' && (
            <span className="problem-turn">
              <Piece type="k" color={color} size={34} />
              {color === 'w' ? t('problems.whiteToMove') : t('problems.blackToMove')}
            </span>
          )}
          {phase === 'play' && <span>{problem.number && `#${problem.number} · `}{today} · {t('daily.noElo')}</span>}
          {phase === 'wrong' && (
            <span>
              <strong>{figurine(sanOf(position, stray!))}</strong>{' '}
              {t('problems.wrongMove', { move: '' }).trim()}
            </span>
          )}
          {done && (
            <span>
              {t('problems.meta', { theme: problemThemeLabel(lang, problem.theme), rating: problem.rating })}{' '}
              {t('daily.comeBack')}
            </span>
          )}
        </p>
      </header>
      <div className="problem-sheet">
        <div className="problem-board" data-no-swipe>
          <Board
            fen={shownFen}
            orientation={color}
            lastMove={lastMove}
            onMove={phase === 'play' && mine && !ended ? onMove : undefined}
            badge={lastMove && (phase === 'right' || phase === 'wrong') ? { square: uciParts(lastMove).to, cls: phase === 'right' ? 'mejor' : 'error' } : undefined}
          />
        </div>
        <section className="problem-actions">
          <div className="row">
            {phase === 'wrong' && <button className="btn primary" onClick={retry}>{t('common.retry')}</button>}
            {done && (
              <button className="btn primary big" onClick={() => void shareDaily()}>
                {t(shareLabel(shareState, 'daily.share'))}
              </button>
            )}
            {!done && <button className="btn" onClick={giveUp}>{t('problems.showSolution')}</button>}
          </div>
        </section>
      </div>
    </div>
  )
}

function Progress() {
  const { t } = useI18n()
  const { problems, elo } = useProfile(useShallow((p) => ({ problems: p.problems, elo: problemElo(p) })))
  return (
    <Fold title={t('problems.progress')}>
      <EloChart history={problems.history} current={elo} pace={t('problems.inProblems')} />
      <dl className="tally">
        <div><dt>{t('problems.firstTry')}</dt><dd>{t('problems.of', { a: problems.solved, b: problems.attempts })}</dd></div>
        <div><dt>{t('problems.bestStreak')}</dt><dd>{problems.bestStreak}</dd></div>
        <div><dt>{t('problems.eloMargin')}</dt><dd>±{Math.round(problems.deviation * 2)}</dd></div>
        <div><dt>{t('problems.peakElo')}</dt><dd>{Math.max(problems.peak, elo)}</dd></div>
      </dl>
    </Fold>
  )
}

/** Cuántos problemas ya jugados se pueden recorrer hacia atrás. */
const HISTORY = 30

function openProblem(find: (p: ProblemEntry) => boolean): Problem | undefined {
  const entry = PROBLEMS.find(find)
  try {
    return entry && resolveProblem(entry)
  } catch {
    return undefined
  }
}

export function ProblemsScreen({ panes, onTab, number }: SectionProps<ProblemTab> & { number?: number }) {
  const { t } = useI18n()
  const seen = useProfile((p) => p.problems.seen)
  /** El que toca: el único que cuenta para el ELO. */
  const [current, setCurrent] = useState(nextProblem)
  const [extra, setExtra] = useState<{ problem: Problem; kind: Extra }>()
  const [round, setRound] = useState(0)
  const [asked, setAsked] = useState<number>()
  const currentTab = activeTab(panes)

  if (number !== asked) {
    setAsked(number)
    // Un número que no está en el banco (quizá de una versión más nueva) deja el que toca.
    const problem = number ? openProblem((p) => p.number === number) : undefined
    if (problem) {
      setExtra({ problem, kind: 'shared' })
      setRound((r) => r + 1)
    }
  }

  const show = (next?: { problem: Problem; kind: Extra }) => {
    // Si el que tocaba ya se ha jugado, pasa a ser historia y toca otro.
    if (seen.at(-1) === current?.problem.id) setCurrent(nextProblem())
    setExtra(next)
    setRound((r) => r + 1)
    // Sin quitar el número de la dirección, volver a abrir el mismo enlace no haría nada.
    if (number) location.replace('#/problemas/free')
  }

  const history = seen.slice(-HISTORY)
  const shownId = extra?.problem.id ?? current?.problem.id
  // El que toca y uno compartido van detrás de toda la historia.
  const at = extra?.kind === 'shared' ? -1 : history.indexOf(shownId ?? '')
  const place = at < 0 ? history.length : at
  const step = (side: -1 | 1): (() => void) | undefined => {
    for (let i = place + side; i >= 0 && i < history.length; i += side) {
      const id = history[i]
      // Un problema retirado del banco sigue en la historia, pero ya no se puede abrir.
      const problem = openProblem((p) => p.id === id)
      if (problem) return () => show({ problem, kind: 'review' })
    }
    return side > 0 && extra ? () => show() : undefined
  }

  return (
    <Panes panes={panes}>
      {(tab) => {
        if (tab === 'daily') return <DailySolver active={currentTab === 'daily'} tab={tab} onTab={onTab} />
        if (!current) return <div className="page narrow"><p>{t('problems.empty')}</p></div>
        return (
          <Solver
            key={round}
            problem={extra?.problem ?? current.problem}
            repeated={current.repeated}
            extra={extra?.kind}
            active={currentTab === 'free'}
            tab={tab}
            onTab={onTab}
            onNext={() => show()}
            onOlder={step(-1)}
            onNewer={step(1)}
          />
        )
      }}
    </Panes>
  )
}
