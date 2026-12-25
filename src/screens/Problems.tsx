import { Chess } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { EloChart } from '../components/EloChart.tsx'
import { activeTab, Panes, type SectionProps } from '../components/Pager.tsx'
import { Tower } from '../components/Tower.tsx'
import { Fold, Piece, Points, Tabs } from '../components/ui.tsx'
import { figurine, replay, sanOf, uciParts } from '../lib/chess.ts'
import { problemThemeLabel } from '../lib/i18n.ts'
import type { ProblemTab } from '../lib/pages.ts'
import { pickDailyProblem, pickProblem, resolveProblem, type Problem } from '../lib/problems.ts'
import { THEMES } from '../lib/rogue.ts'
import { dailyDateKey } from '../lib/roguelike.ts'
import { shareCard } from '../lib/shareCard.ts'
import { play } from '../lib/sound.ts'
import { useI18n } from '../lib/useI18n.ts'
import { PROBLEMS } from '../problems/index.ts'
import { currentStreak, PROBLEM_POINTS, problemElo, useProfile } from '../store/profile.ts'

type Phase = 'play' | 'wrong' | 'right' | 'shown'

/** Resuelve la siguiente línea del banco; si alguna tiene jugadas imposibles, la salta. */
function nextProblem(): { problem: Problem; repeated: boolean } | undefined {
  const profile = useProfile.getState()
  let bank = PROBLEMS
  for (;;) {
    const pick = pickProblem(bank, problemElo(profile), profile.problems.seen)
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

function Solver({ problem, repeated, onNext, active, tab, onTab }: { problem: Problem; repeated: boolean; onNext: () => void; active: boolean } & TabBarProps) {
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

  const position = useMemo(() => replay(fen, moves.slice(0, ply)).fen(), [fen, moves, ply])
  const shownFen = useMemo(() => (stray ? replay(position, [stray]).fen() : position), [position, stray])
  const mine = position.split(' ')[1] === color
  const ended = ply >= moves.length
  const lastMove = stray ?? moves[ply - 1]

  const settle = (solved: boolean) => {
    if (!result) setResult({ solved, delta: recordProblem(problem, solved) })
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
  }, [result, problem])

  const delta = result?.delta
  const done = phase === 'right' || phase === 'shown'
  const clean = !!result?.solved && !repeated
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
      <Tower elo={elo} mood={result && !repeated ? (result.solved ? 'up' : 'down') : undefined} />
      <header className="problem-head">
        <Tabs label={t('nav.problems')} tabs={tabItems} value={tab} onChange={onTab} />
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
          {phase === 'play' && (result ? t('problems.keepLooking') : repeated && t('problems.allSeen'))}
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
            {done && <button className="btn primary big" onClick={onNext}>{t('common.next')}</button>}
            {!done && <button className="btn" onClick={giveUp}>{t('problems.showSolution')}</button>}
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
  const { dailyProblem, recordDailyProblem, pieceSet, theme } = useProfile(
    useShallow((p) => ({
      dailyProblem: p.dailyProblem,
      recordDailyProblem: p.recordDailyProblem,
      pieceSet: p.pieceSet,
      theme: p.theme,
    })),
  )

  const alreadySolved = dailyProblem.solvedDates.includes(today)
  const [phase, setPhase] = useState<Phase>(alreadySolved ? 'right' : 'play')
  const [ply, setPly] = useState(alreadySolved && problem ? problem.moves.length : 0)
  const [stray, setStray] = useState<string>()
  const [shareState, setShareState] = useState<'' | 'shared' | 'downloaded'>('')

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
    // Posición inicial antes de la respuesta del jugador (sin spoilers).
    const setupMoves = problem.rivalFirst ? [moves[0]] : []
    const startPos = replay(fen, setupMoves).fen()
    const setupMove = problem.rivalFirst ? uciParts(moves[0]) : undefined
    const board = THEMES.find((x) => x.id === theme) ?? THEMES[0]
    const triesText = attempts <= 1 ? t('daily.attemptsOne') : t('daily.attemptsMany', { n: attempts })
    const res = await shareCard({
      tone: phase === 'right' ? 'win' : 'challenge',
      title: t('daily.shareTitle'),
      subtitle: t('daily.shareSub', { date: today, attempts: triesText }),
      fen: startPos,
      orientation: color,
      lastMove: setupMove,
      stats: [
        { value: String(streak), label: t('daily.shareStatStreak') },
        { value: String(problem.rating), label: t('daily.shareStatDiff') },
      ],
      pieceSet,
      board: { light: board.light, dark: board.dark },
    })
    setShareState(res)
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
          {phase === 'play' && <span>{today} · {t('daily.noElo')}</span>}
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
                {shareState === 'shared' ? t('common.shared') : shareState === 'downloaded' ? t('common.saved') : t('daily.share')}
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

export function ProblemsScreen({ panes, onTab }: SectionProps<ProblemTab>) {
  const { t } = useI18n()
  const [current, setCurrent] = useState(nextProblem)
  const [round, setRound] = useState(0)
  const currentTab = activeTab(panes)

  return (
    <Panes panes={panes}>
      {(tab) => {
        if (tab === 'daily') return <DailySolver active={currentTab === 'daily'} tab={tab} onTab={onTab} />
        if (!current) return <div className="page narrow"><p>{t('problems.empty')}</p></div>
        return (
          <Solver
            key={round}
            {...current}
            active={currentTab === 'free'}
            tab={tab}
            onTab={onTab}
            onNext={() => { setCurrent(nextProblem()); setRound((r) => r + 1) }}
          />
        )
      }}
    </Panes>
  )
}
