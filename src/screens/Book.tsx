import type { DrawShape } from '@lichess-org/chessground/draw'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { figurine, uciParts } from '../lib/chess.ts'
import { ENDGAMES, type EndgameDrill } from '../lib/endgames.ts'
import { openingGroups } from '../lib/openings.ts'
import { missionForOpening, QUALITY_INFO } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { play } from '../lib/sound.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

const GROUPS = openingGroups()
const ALL_LINES = GROUPS.flatMap((g, gi) => g.lines.map((l) => ({ ...l, groupIndex: gi, groupTitle: g.name })))

const GUIDED_BLOCKS: { title: string; subtitle: string; openings: string[] }[] = [
  {
    title: '1. Primeros pasos',
    subtitle: 'Control del centro y desarrollo rápido.',
    openings: ['Apertura del peón de rey', 'Apertura del peón de dama', 'Apertura Italiana', 'Sistema Londres'],
  },
  {
    title: '2. Clásicas esenciales',
    subtitle: 'Las aperturas más jugadas a todos los niveles.',
    openings: ['Apertura Española', 'Apertura Escocesa', 'Gambito de dama', 'Defensa Siciliana'],
  },
  {
    title: '3. Defensas sólidas',
    subtitle: 'Respuestas fiables con piezas negras.',
    openings: ['Defensa Francesa', 'Defensa Caro-Kann', 'Defensa Escandinava', 'Defensa India de rey'],
  },
  {
    title: '4. Variantes agudas',
    subtitle: 'Gámbitos y líneas tácticas para sorprender.',
    openings: ['Gambito Evans', 'Gambito de rey', 'Siciliana: Dragón', 'Ataque Fegatello'],
  },
]

type BookTab = 'path' | 'library' | 'endgames'
type LibraryFilter = 'all' | 'done' | 'todo' | 'unlock'

function findOpening(target?: string): { group: number; name: string } {
  if (target) {
    for (let g = 0; g < GROUPS.length; g++) {
      const exact = GROUPS[g].lines.find((l) => l.name === target)
      if (exact) return { group: g, name: exact.name }
    }
    const lower = target.toLowerCase()
    for (let g = 0; g < GROUPS.length; g++) {
      const partial = GROUPS[g].lines.find((l) => l.name.toLowerCase().includes(lower))
      if (partial) return { group: g, name: partial.name }
    }
  }
  return { group: 0, name: GROUPS[0].lines[1].name }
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

  const initial = findOpening(opening)
  const [tab, setTab] = useState<BookTab>(opening ? 'library' : 'path')
  const [group, setGroup] = useState(initial.group)
  const [name, setName] = useState(initial.name)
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
    const target = findOpening(opening)
    setTab('library')
    setGroup(target.group)
    setName(target.name)
    setPly(0)
    setPracticing(false)
    setPracticeDone(false)
    setHintMove(null)
    setRunning(true)
  }, [opening])

  const line = useMemo(
    () => ALL_LINES.find((l) => l.name === name) ?? GROUPS[group].lines[0],
    [name, group],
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

  const choose = (nextName: string, nextGroup?: number) => {
    if (nextGroup !== undefined) setGroup(nextGroup)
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

  return (
    <div className="book">
      <section className="book-board">
        <Board
          fen={fen}
          orientation={practicing ? practiceColor : 'w'}
          lastMove={last}
          onMove={canPracticeMove ? handlePracticeMove : undefined}
          shapes={shapes}
        />
        {practicing ? (
          <div className="ask">
            <p aria-live="polite">
              {practiceDone ? (
                <><strong>¡Línea completada!</strong> Ya dominas {line.name}.</>
              ) : hintMove ? (
                <>Casi: prueba <strong>{figurine(line.moves[ply])}</strong> (flecha azul).</>
              ) : (
                <>Practica <strong>{line.name}</strong> ({ply}/{line.moves.length}). Tu turno.</>
              )}
            </p>
            {practiceDone ? (
              <button className="btn primary" onClick={() => startPractice(practiceColor)}>Repetir</button>
            ) : (
              <button className="btn" onClick={() => setHintMove(expectedUcis[ply] ?? null)}>Pista</button>
            )}
            <button className="btn" onClick={() => { setPracticing(false); setHintMove(null) }}>Salir</button>
          </div>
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
              <button className="btn primary" onClick={() => startPractice('w')}>Practicar (Blancas)</button>
              <button className="btn" onClick={() => startPractice('b')}>Practicar (Negras)</button>
            </div>
          </>
        )}
        {activeMission && (
          <div className="mission-banner">
            <span className="token sprite-token" style={{ borderColor: QUALITY_INFO[activeMission.quality].color }}>
              <ItemSprite sprite={activeMission.sprite} size={28} />
            </span>
            <span>
              <strong>Desbloquea {activeMission.name}</strong> ({QUALITY_INFO[activeMission.quality].tag}): {activeMission.text}
            </span>
          </div>
        )}
      </section>

      <section className="book-list">
        <div className="modes" role="tablist" aria-label="Vistas de Jugadas">
          <button role="tab" aria-pressed={tab === 'path'} aria-selected={tab === 'path'} onClick={() => setTab('path')}>Camino</button>
          <button role="tab" aria-pressed={tab === 'library'} aria-selected={tab === 'library'} onClick={() => setTab('library')}>Biblioteca</button>
          <button role="tab" aria-pressed={tab === 'endgames'} aria-selected={tab === 'endgames'} onClick={() => setTab('endgames')}>Finales</button>
        </div>

        {tab === 'path' && (
          <div className="guided-path">
            <h1>{line.name}</h1>
            {GUIDED_BLOCKS.map((block) => (
              <div key={block.title} className="path-block">
                <h2>{block.title}</h2>
                <p>{block.subtitle}</p>
                <ul>
                  {block.openings.map((opName) => {
                    const entry = ALL_LINES.find((l) => l.name === opName)
                    if (!entry) return null
                    const isPlayed = played.has(opName)
                    const isPracticed = practiced.has(opName)
                    const mission = missionForOpening(opName, unlockedRogueItems)
                    return (
                      <li key={opName}>
                        <button aria-pressed={opName === line.name} onClick={() => choose(opName, entry.groupIndex)}>
                          <span>{opName}</span>
                          <span className="book-badges">
                            {mission && (
                              <span className="mission-pill" style={{ background: QUALITY_INFO[mission.quality].color }} title={`Desbloquea ${mission.name}`}>
                                {QUALITY_INFO[mission.quality].tag}
                              </span>
                            )}
                            {isPlayed ? <span className="played">Hecha</span> : isPracticed ? <span className="played soft">Practicada</span> : null}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {tab === 'library' && (
          <>
            <h1>{line.name}</h1>
            <input
              type="search"
              className="search-input"
              aria-label="Buscar apertura"
              placeholder="Buscar apertura o variante…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="chips" role="group" aria-label="Filtros de biblioteca">
              {([['all', 'Todas'], ['done', 'Hechas'], ['todo', 'Pendientes'], ['unlock', 'Con carta']] as const).map(([id, label]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
              ))}
            </div>
            <ul>
              {filteredLibrary.map((l) => {
                const mission = missionForOpening(l.name, unlockedRogueItems)
                return (
                  <li key={l.name}>
                    <button aria-pressed={l.name === line.name} onClick={() => choose(l.name, l.groupIndex)}>
                      <span>{l.name}</span>
                      <span className="book-badges">
                        {mission && (
                          <span className="mission-pill" style={{ background: QUALITY_INFO[mission.quality].color }} title={`Desbloquea ${mission.name}`}>
                            {QUALITY_INFO[mission.quality].tag}
                          </span>
                        )}
                        {played.has(l.name) ? <span className="played">Hecha</span> : practiced.has(l.name) ? <span className="played soft">Practicada</span> : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {!filteredLibrary.length && <p>No hay aperturas que coincidan con ese filtro.</p>}
          </>
        )}

        {tab === 'endgames' && (
          <div className="endgames-list">
            <h1>Finales esenciales</h1>
            <p>Practica mates y finales clave contra el motor ({doneEndgames.size}/{ENDGAMES.length} completados).</p>
            <div className="choices">
              {ENDGAMES.map((drill) => {
                const done = doneEndgames.has(drill.id)
                return (
                  <button key={drill.id} className="choice" onClick={() => launchEndgame(drill)}>
                    <span className="draft-meta">
                      <span className="scope-tag">{drill.level}</span>
                      {done && <span className="played">Completado</span>}
                    </span>
                    <strong>{drill.name}</strong>
                    <small>{drill.goal}</small>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
