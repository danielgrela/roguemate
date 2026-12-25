import type { DrawShape } from '@lichess-org/chessground/draw'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemToken } from '../components/RogueItem.tsx'
import { activeTab, Panes, type SectionProps } from '../components/Pager.tsx'
import { Road } from '../components/Road.tsx'
import { Sheet, Tabs } from '../components/ui.tsx'
import { figurine, lineStates, uciParts } from '../lib/chess.ts'
import { ENDGAMES, type EndgameDrill } from '../lib/endgames.ts'
import { openingGroups } from '../lib/openings.ts'
import { LESSONS, nextLesson, type Lesson } from '../lib/road.ts'
import { BOOK_TABS, LESSON, type BookTab } from '../lib/pages.ts'
import { missionForOpening } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { play } from '../lib/sound.ts'
import { useI18n } from '../lib/useI18n.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'
import { LessonScreen } from './Lesson.tsx'

const GROUPS = openingGroups()
const ALL_LINES = GROUPS.flatMap((g) => g.lines.map((l) => ({ ...l, groupTitle: g.name })))

type LibraryFilter = 'all' | 'repertoire' | 'done' | 'todo' | 'unlock'

function findOpening(target?: string): string {
  if (!target) return GROUPS[0].lines[1].name
  const lower = target.toLowerCase()
  const found = ALL_LINES.find((l) => l.name === target) ?? ALL_LINES.find((l) => l.name.toLowerCase().includes(lower))
  return (found ?? GROUPS[0].lines[1]).name
}

/** Una fila de cualquiera de las listas: nombre y, si ya se ha hecho, una marca. */
function Row({ name, done, selected, onClick }: { name: string; done?: string; selected: boolean; onClick: () => void }) {
  return (
    <li>
      <button aria-pressed={selected} onClick={onClick}>
        {name}
        {done && <span className="mark" title={done}><Icon name="check" size={18} /><span className="sr-only">{done}</span></span>}
      </button>
    </li>
  )
}

/** Prefijo de ruta de un final: al terminar de jugarlo se vuelve a su ficha. */
const ENDGAME = 'final:'
const findEndgame = (target?: string) => (target?.startsWith(ENDGAME) ? ENDGAMES.find((d) => ENDGAME + d.id === target) : undefined) ?? null
const openLesson = (l: Lesson) => go('jugadas', encodeURIComponent(LESSON + l.name))

type BookProps = SectionProps<BookTab> & { opening?: string }

export function BookScreen({ opening, ...section }: BookProps) {
  const { practicedOpenings, markOpeningPracticed } = useProfile(
    useShallow((p) => ({ practicedOpenings: p.practicedOpenings, markOpeningPracticed: p.markOpeningPracticed })),
  )
  const lesson = opening?.startsWith(LESSON) ? LESSONS.find((l) => l.name === opening.slice(LESSON.length)) : undefined
  const learn = useCallback(() => { if (lesson) markOpeningPracticed(lesson.name) }, [lesson, markOpeningPracticed])
  if (!lesson) return <BookTabs {...section} opening={opening?.startsWith(LESSON) ? undefined : opening} />
  return (
    <div className="pane">
      <LessonScreen
        key={lesson.name}
        lesson={lesson}
        following={nextLesson(new Set([...practicedOpenings, lesson.name]))}
        onLearned={learn}
        onOpen={openLesson}
        onClose={() => go('jugadas')}
      />
    </div>
  )
}

function RoadTab({ practiced, onLibrary }: { practiced: ReadonlySet<string>; onLibrary: (name: string) => void }) {
  const { t } = useI18n()
  const [locked, setLocked] = useState<Lesson | null>(null)
  const next = nextLesson(practiced)
  const learned = LESSONS.filter((l) => practiced.has(l.name)).length
  return (
    <>
      <section className="road-next">
        <h1>{next ? next.name : t('book.completed')}</h1>
        <p>{next ? next.idea : t('book.completedDesc')}</p>
        {next && <div className="road-preview"><Board fen={lineStates(next.moves).at(-1)!.fen} orientation={next.color} /></div>}
        {next && <button className="btn primary big" onClick={() => openLesson(next)}>{t('book.startLesson')}</button>}
        <div className="road-total">
          <progress max={LESSONS.length} value={learned} aria-label={t('nav.openings')} />
          <span>{t('book.learned', { a: learned, b: LESSONS.length })}</span>
        </div>
      </section>
      <Road done={practiced} onOpen={openLesson} onLocked={setLocked} />
      {locked && (
        <Sheet title={locked.name} onClose={() => setLocked(null)}>
          <p>{locked.idea}</p>
          <p>{t('book.lockedNote')}</p>
          <button className="btn primary" onClick={() => onLibrary(locked.name)}>{t('book.seeInLibrary')}</button>
          <button className="link" onClick={() => setLocked(null)}>{t('common.close')}</button>
        </Sheet>
      )}
    </>
  )
}

function BookTabs({ panes, onTab, opening }: BookProps) {
  const { t } = useI18n()
  const { games, unlockedRogueItems, practicedOpenings, repertoire, completedEndgames, markOpeningPracticed, toggleRepertoire } = useProfile(
    useShallow((p) => ({
      games: p.games,
      unlockedRogueItems: p.unlockedRogueItems,
      practicedOpenings: p.practicedOpenings,
      repertoire: p.repertoire,
      completedEndgames: p.completedEndgames,
      markOpeningPracticed: p.markOpeningPracticed,
      toggleRepertoire: p.toggleRepertoire,
    })),
  )
  const played = useMemo(() => new Set(games.map((g) => g.opening)), [games])
  const practiced = useMemo(() => new Set(practicedOpenings), [practicedOpenings])
  const repSet = useMemo(() => new Set(repertoire), [repertoire])
  const doneEndgames = useMemo(() => new Set(completedEndgames), [completedEndgames])

  const tab = activeTab(panes)
  /** Final elegido; sin él, la ficha muestra la apertura `name`. */
  const [drill, setDrill] = useState(() => findEndgame(opening))
  const [name, setName] = useState(() => findOpening(opening))
  const [ply, setPly] = useState(0)
  const [running, setRunning] = useState(true)
  const [practicing, setPracticing] = useState(false)
  const [practiceColor, setPracticeColor] = useState<'w' | 'b'>('w')
  const [hintMove, setHintMove] = useState<string | null>(null)
  const [practiceDone, setPracticeDone] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<LibraryFilter>('all')

  useEffect(() => {
    if (!opening) return
    const endgame = findEndgame(opening)
    setDrill(endgame)
    if (!endgame) setName(findOpening(opening))
    setPly(0)
    setPracticing(false)
    setPracticeDone(false)
    setHintMove(null)
    setRunning(true)
  }, [opening])

  const line = useMemo(
    () => ALL_LINES.find((l) => l.name === name)!,
    [name],
  )
  const states = useMemo(() => lineStates(line.moves), [line])
  const expectedUcis = useMemo(() => states.slice(1).map((s) => s.uci!), [states])
  const activeMission = missionForOpening(line.name, unlockedRogueItems)

  // Reproducción automática en modo Ver.
  useEffect(() => {
    if (tab !== 'library' || drill || practicing || !running) return
    if (ply >= line.moves.length) return setRunning(false)
    const t = setTimeout(() => setPly(ply + 1), ply ? 650 : 350)
    return () => clearTimeout(t)
  }, [tab, drill, practicing, running, ply, line])

  // Respuesta automática del oponente en modo Practicar.
  useEffect(() => {
    if (!practicing || practiceDone) return
    if (ply >= expectedUcis.length) {
      setPracticeDone(true)
      markOpeningPracticed(line.name)
      play('win')
      return
    }
    const turn: 'w' | 'b' = ply % 2 === 0 ? 'w' : 'b'
    if (turn !== practiceColor) {
      const t = setTimeout(() => {
        setPly((p) => p + 1)
        play('move')
      }, 320)
      return () => clearTimeout(t)
    }
  }, [practicing, practiceDone, ply, expectedUcis, practiceColor, line.name, markOpeningPracticed])

  const { fen, uci: last } = states[ply]

  const choose = (nextName: string) => {
    setDrill(null)
    setName(nextName)
    setPly(0)
    setPracticing(false)
    setPracticeDone(false)
    setHintMove(null)
    setRunning(true)
  }

  const startPractice = (color: 'w' | 'b' = 'w') => {
    setPracticeColor(color)
    setPracticing(true)
    setPracticeDone(false)
    setHintMove(null)
    setRunning(false)
    setPly(0)
  }

  const handlePracticeMove = (uci: string) => {
    if (!practicing || practiceDone || ply >= expectedUcis.length) return
    const target = expectedUcis[ply]
    if (uci === target) {
      setHintMove(null)
      play('move')
      setPly((p) => p + 1)
    } else {
      play('warn')
      setHintMove(target)
    }
  }

  const step = (to: number) => {
    setPracticing(false)
    setRunning(false)
    setHintMove(null)
    setPly(Math.max(0, Math.min(line.moves.length, to)))
  }

  const launchEndgame = (drill: EndgameDrill) => {
    useGame.getState().start(
      buildConfig({
        mode: 'free',
        rival: { name: drill.name, piece: 'k', elo: drill.elo, mods: [] },
        color: drill.color,
        customFen: drill.fen,
        endgameId: drill.id,
        pure: true,
      }),
    )
    go('partida')
  }

  const filteredLibrary = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ALL_LINES.filter((l) => {
      if (q && !l.name.toLowerCase().includes(q) && !l.groupTitle.toLowerCase().includes(q)) return false
      if (filter === 'repertoire') return repSet.has(l.name)
      if (filter === 'done') return played.has(l.name) || practiced.has(l.name)
      if (filter === 'todo') return !played.has(l.name) && !practiced.has(l.name)
      if (filter === 'unlock') return !!missionForOpening(l.name, unlockedRogueItems)
      return true
    })
  }, [query, filter, played, practiced, repSet, unlockedRogueItems])

  // «Final» encuentra todos, igual que el nombre de una familia encuentra sus aperturas.
  const filteredEndgames = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ENDGAMES.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q) && !(q.length > 2 && 'finales'.startsWith(q))) return false
      if (filter === 'done') return doneEndgames.has(d.id)
      if (filter === 'todo') return !doneEndgames.has(d.id)
      return filter === 'all'
    })
  }, [query, filter, doneEndgames])

  const practiceTurn: 'w' | 'b' = ply % 2 === 0 ? 'w' : 'b'
  const canPracticeMove = practicing && !practiceDone && ply < expectedUcis.length && practiceTurn === practiceColor
  const shapes: DrawShape[] = hintMove
    ? [{ orig: uciParts(hintMove).from, dest: uciParts(hintMove).to, brush: 'blue' }]
    : []

  const doneLabel = (opName: string) => (played.has(opName) ? 'Jugada' : practiced.has(opName) ? 'Practicada' : undefined)
  const openingRow = (opName: string) => (
    <Row key={opName} name={opName} done={doneLabel(opName)} selected={!drill && opName === line.name} onClick={() => choose(opName)} />
  )
  const endgameRow = (d: EndgameDrill) => (
    <Row key={d.id} name={d.name} done={doneEndgames.has(d.id) ? 'Completado' : undefined} selected={d.id === drill?.id}
      onClick={() => { setPracticing(false); setHintMove(null); setDrill(d) }} />
  )
  const searching = filter !== 'all' || !!query.trim()

  const bookTabs = BOOK_TABS.map(([id]) => [id, t(`tab.${id}` as const)] as const)
  const tabs = (current: BookTab) => <Tabs label={t('nav.openings')} tabs={bookTabs} value={current} onChange={onTab} />
  const road = () => (
    <div className="path">
      {tabs('road')}
      <RoadTab practiced={practiced} onLibrary={(n) => { choose(n); onTab('library'); scrollTo(0, 0) }} />
    </div>
  )
  const library = () => (
    <div className="book">
      {tabs('library')}
      <section className="book-board" data-no-swipe={practicing || undefined}>
        <Board
          fen={drill ? drill.fen : fen}
          orientation={drill ? drill.color : practicing ? practiceColor : 'w'}
          lastMove={drill ? undefined : last}
          onMove={!drill && canPracticeMove ? handlePracticeMove : undefined}
          shapes={drill ? [] : shapes}
        />
        <h1>{drill ? drill.name : line.name}</h1>
        {drill ? (
          <>
            <p>{drill.goal} Nivel {drill.level.toLowerCase()}.</p>
            <button className="btn primary" onClick={() => launchEndgame(drill)}>Jugar este final</button>
          </>
        ) : practicing ? (
          <>
            <p aria-live="polite">
              {practiceDone
                ? 'Línea completada.'
                : hintMove
                  ? <>La jugada es <strong>{figurine(line.moves[ply])}</strong>. Sigue la flecha.</>
                  : `Haz la siguiente jugada de la línea (${ply} de ${line.moves.length}).`}
            </p>
            <div className="row">
              {practiceDone
                ? <button className="btn primary" onClick={() => startPractice(practiceColor)}>Repetir</button>
                : <button className="btn" onClick={() => setHintMove(expectedUcis[ply] ?? null)}>Pista</button>}
              <button className="btn" onClick={() => { setPracticing(false); setHintMove(null) }}>Salir</button>
            </div>
          </>
        ) : (
          <>
            <div className="stepper">
              <button className="round" aria-label="Jugada anterior" disabled={ply === 0} onClick={() => step(ply - 1)}><Icon name="left" /></button>
              <p>
                {line.moves.map((m, i) => (
                  <button key={i} className={i + 1 === ply ? 'on' : undefined} onClick={() => step(i + 1)}>
                    {i % 2 === 0 && <small>{i / 2 + 1}.</small>}{figurine(m)}
                  </button>
                ))}
              </p>
              <button className="round" aria-label="Jugada siguiente" disabled={ply === line.moves.length} onClick={() => step(ply + 1)}><Icon name="right" /></button>
            </div>
            <div className="row">
              <button className="btn primary" onClick={() => startPractice('w')}>{t('book.practice')} ({t('common.white')})</button>
              <button className="btn" onClick={() => startPractice('b')}>{t('common.black')}</button>
              <button
                className="btn"
                aria-pressed={repSet.has(line.name)}
                onClick={() => toggleRepertoire(line.name)}
              >
                {repSet.has(line.name) ? `★ ${t('book.inRepertoire')}` : `☆ ${t('book.filterRepertoire')}`}
              </button>
            </div>
            {activeMission && (
              <div className="reward">
                <ItemToken id={activeMission.id} size={48} />
                <p>Juégala en una partida y consigues <strong>{activeMission.name}</strong>.</p>
              </div>
            )}
          </>
        )}
      </section>

      <section className="book-list">
        <input
          type="search"
          aria-label={t('book.search')}
          placeholder={t('book.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label={t('book.filterAll')} value={filter} onChange={(e) => setFilter(e.target.value as LibraryFilter)}>
          <option value="all">{t('book.filterAll')}</option>
          <option value="repertoire">{t('book.filterRepertoire')} ({repertoire.length})</option>
          <option value="done">{t('book.filterDone')}</option>
          <option value="todo">{t('book.filterTodo')}</option>
          <option value="unlock">{t('book.filterUnlock')}</option>
        </select>
        {!searching ? (
          <>
            <details name="familias" className="fold" open={!!drill}>
              <summary>Finales<span className="fold-now">{doneEndgames.size} de {ENDGAMES.length}</span></summary>
              <ul>{ENDGAMES.map(endgameRow)}</ul>
            </details>
            {GROUPS.map((group) => (
              <details key={group.name} name="familias" className="fold" open={!drill && group.lines.some((l) => l.name === line.name)}>
                <summary>
                  {group.name}
                  <span className="fold-now">{group.lines.filter((l) => doneLabel(l.name)).length} de {group.lines.length}</span>
                </summary>
                <ul>{group.lines.map((l) => openingRow(l.name))}</ul>
              </details>
            ))}
          </>
        ) : filteredLibrary.length || filteredEndgames.length ? (
          <ul>{filteredEndgames.map(endgameRow)}{filteredLibrary.map((l) => openingRow(l.name))}</ul>
        ) : (
          <p>Nada coincide. Prueba con otro nombre o filtro.</p>
        )}
      </section>
    </div>
  )

  return <Panes panes={panes}>{(t) => (t === 'road' ? road() : library())}</Panes>
}
