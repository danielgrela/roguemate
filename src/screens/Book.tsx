import type { DrawShape } from '@lichess-org/chessground/draw'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemToken } from '../components/RogueItem.tsx'
import { Tabs } from '../components/ui.tsx'
import { figurine, uciParts } from '../lib/chess.ts'
import { ENDGAMES, type EndgameDrill } from '../lib/endgames.ts'
import { openingGroups } from '../lib/openings.ts'
import { missionForOpening } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { play } from '../lib/sound.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

const GROUPS = openingGroups()
const ALL_LINES = GROUPS.flatMap((g) => g.lines.map((l) => ({ ...l, groupTitle: g.name })))

const GUIDED_BLOCKS: { title: string; openings: string[] }[] = [
  {
    title: 'Primeros pasos',
    openings: ['Apertura del peón de rey', 'Apertura del peón de dama', 'Apertura Italiana', 'Sistema Londres'],
  },
  {
    title: 'Clásicas esenciales',
    openings: ['Apertura Española', 'Apertura Escocesa', 'Gambito de dama', 'Defensa Siciliana'],
  },
  {
    title: 'Defensas sólidas',
    openings: ['Defensa Francesa', 'Defensa Caro-Kann', 'Defensa Escandinava', 'Defensa India de rey'],
  },
  {
    title: 'Variantes agudas',
    openings: ['Gambito Evans', 'Gambito de rey', 'Siciliana: Dragón', 'Ataque Fegatello'],
  },
]

const TABS = [['openings', 'Aperturas'], ['endgames', 'Finales']] as const
type BookTab = (typeof TABS)[number][0]
const LEVELS = ['Básico', 'Intermedio', 'Avanzado'] as const
type LibraryFilter = 'all' | 'done' | 'todo' | 'unlock'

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

function lineUcis(sans: string[]): string[] {
  const chess = new Chess()
  return sans.map((san) => chess.move(san).lan)
}

export function BookScreen({ opening }: { opening?: string }) {
  const { games, unlockedRogueItems, practicedOpenings, completedEndgames, markOpeningPracticed } = useProfile(
    useShallow((p) => ({
      games: p.games,
      unlockedRogueItems: p.unlockedRogueItems,
      practicedOpenings: p.practicedOpenings,
      completedEndgames: p.completedEndgames,
      markOpeningPracticed: p.markOpeningPracticed,
    })),
  )
  const played = useMemo(() => new Set(games.map((g) => g.opening)), [games])
  const practiced = useMemo(() => new Set(practicedOpenings), [practicedOpenings])
  const doneEndgames = useMemo(() => new Set(completedEndgames), [completedEndgames])

  const [tab, setTab] = useState<BookTab>('openings')
  const [library, setLibrary] = useState(false)
  const [drill, setDrill] = useState(ENDGAMES[0])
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
    setTab('openings')
    setName(findOpening(opening))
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
  const expectedUcis = useMemo(() => lineUcis(line.moves), [line])
  const activeMission = missionForOpening(line.name, unlockedRogueItems)

  // Reproducción automática en modo Ver.
  useEffect(() => {
    if (practicing || !running) return
    if (ply >= line.moves.length) return setRunning(false)
    const t = setTimeout(() => setPly(ply + 1), ply ? 650 : 350)
    return () => clearTimeout(t)
  }, [practicing, running, ply, line])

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

  const { fen, last } = useMemo(() => {
    const chess = new Chess()
    let uci: string | undefined
    for (const san of line.moves.slice(0, ply)) uci = chess.move(san).lan
    return { fen: chess.fen(), last: uci }
  }, [line, ply])

  const choose = (nextName: string) => {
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
      if (filter === 'done') return played.has(l.name) || practiced.has(l.name)
      if (filter === 'todo') return !played.has(l.name) && !practiced.has(l.name)
      if (filter === 'unlock') return !!missionForOpening(l.name, unlockedRogueItems)
      return true
    })
  }, [query, filter, played, practiced, unlockedRogueItems])

  const practiceTurn: 'w' | 'b' = ply % 2 === 0 ? 'w' : 'b'
  const canPracticeMove = practicing && !practiceDone && ply < expectedUcis.length && practiceTurn === practiceColor
  const shapes: DrawShape[] = hintMove
    ? [{ orig: uciParts(hintMove).from, dest: uciParts(hintMove).to, brush: 'blue' }]
    : []

  const doneLabel = (opName: string) => (played.has(opName) ? 'Jugada' : practiced.has(opName) ? 'Practicada' : undefined)
  const openingRow = (opName: string) => (
    <Row key={opName} name={opName} done={doneLabel(opName)} selected={opName === line.name} onClick={() => choose(opName)} />
  )
  const searching = library || !!query.trim()
  const endgames = tab === 'endgames'

  return (
    <div className="book">
      <Tabs label="Qué practicar" tabs={TABS} value={tab} onChange={setTab} />
      <section className="book-board">
        <Board
          fen={endgames ? drill.fen : fen}
          orientation={endgames ? drill.color : practicing ? practiceColor : 'w'}
          lastMove={endgames ? undefined : last}
          onMove={!endgames && canPracticeMove ? handlePracticeMove : undefined}
          shapes={endgames ? [] : shapes}
        />
        <h1>{endgames ? drill.name : line.name}</h1>
        {endgames ? (
          <>
            <p>{drill.goal}</p>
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
              <button className="btn primary" onClick={() => startPractice('w')}>Practicar con blancas</button>
              <button className="btn" onClick={() => startPractice('b')}>Con negras</button>
            </div>
            {activeMission && (
              <div className="reward">
                <ItemToken id={activeMission.id} size={26} />
                <p>Juégala en una partida y consigues <strong>{activeMission.name}</strong>.</p>
              </div>
            )}
          </>
        )}
      </section>

      <section className="book-list">
        {endgames ? (
          LEVELS.map((level) => (
            <div key={level}>
              <h2>{level}</h2>
              <ul>
                {ENDGAMES.filter((d) => d.level === level).map((d) => (
                  <Row key={d.id} name={d.name} done={doneEndgames.has(d.id) ? 'Completado' : undefined} selected={d.id === drill.id} onClick={() => setDrill(d)} />
                ))}
              </ul>
            </div>
          ))
        ) : (
          <>
            <input
              type="search"
              aria-label="Buscar apertura"
              placeholder="Buscar apertura"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {searching ? (
              <>
                <div className="filters">
                  <select aria-label="Mostrar" value={filter} onChange={(e) => setFilter(e.target.value as LibraryFilter)}>
                    <option value="all">Todas</option>
                    <option value="done">Hechas</option>
                    <option value="todo">Pendientes</option>
                    <option value="unlock">Con objeto de premio</option>
                  </select>
                  <button className="link" onClick={() => { setLibrary(false); setQuery(''); setFilter('all') }}>Volver a las esenciales</button>
                </div>
                {filteredLibrary.length
                  ? <ul>{filteredLibrary.map((l) => openingRow(l.name))}</ul>
                  : <p>Ninguna apertura coincide. Prueba con otro nombre o filtro.</p>}
              </>
            ) : (
              <>
                {GUIDED_BLOCKS.map((block) => (
                  <details key={block.title} name="camino" className="fold" open={block.openings.includes(line.name)}>
                    <summary>
                      {block.title}
                      <span className="fold-now">{block.openings.filter(doneLabel).length} de {block.openings.length}</span>
                    </summary>
                    <ul>{block.openings.map(openingRow)}</ul>
                  </details>
                ))}
                <button className="link" onClick={() => setLibrary(true)}>Ver las {ALL_LINES.length} aperturas</button>
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
