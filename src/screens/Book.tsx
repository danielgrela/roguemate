import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { figurine } from '../lib/chess.ts'
import { openingGroups } from '../lib/openings.ts'
import { missionForOpening, QUALITY_INFO } from '../lib/roguelike.ts'
import { useProfile } from '../store/profile.ts'

const GROUPS = openingGroups()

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

export function BookScreen({ opening }: { opening?: string }) {
  const { games, unlockedRogueItems } = useProfile(
    useShallow((p) => ({ games: p.games, unlockedRogueItems: p.unlockedRogueItems })),
  )
  const played = useMemo(() => new Set(games.map((g) => g.opening)), [games])
  const initial = findOpening(opening)
  const [group, setGroup] = useState(initial.group)
  const [name, setName] = useState(initial.name)
  const [ply, setPly] = useState(0)
  const [running, setRunning] = useState(true)

  useEffect(() => {
    if (!opening) return
    const target = findOpening(opening)
    setGroup(target.group)
    setName(target.name)
    setPly(0)
    setRunning(true)
  }, [opening])

  const { lines, idea } = GROUPS[group]
  const line = lines.find((l) => l.name === name) ?? lines[0]
  const activeMission = missionForOpening(line.name, unlockedRogueItems)

  // La línea elegida se juega sola una vez; las flechas toman el mando.
  useEffect(() => {
    if (!running) return
    if (ply >= line.moves.length) return setRunning(false)
    const t = setTimeout(() => setPly(ply + 1), ply ? 650 : 350)
    return () => clearTimeout(t)
  }, [running, ply, line])

  const { fen, last } = useMemo(() => {
    const chess = new Chess()
    let uci: string | undefined
    for (const san of line.moves.slice(0, ply)) uci = chess.move(san).lan
    return { fen: chess.fen(), last: uci }
  }, [line, ply])

  const choose = (next: string) => {
    setName(next)
    setPly(0)
    setRunning(true)
  }
  const step = (to: number) => {
    setRunning(false)
    setPly(Math.max(0, Math.min(line.moves.length, to)))
  }

  return (
    <div className="book">
      <section className="book-board">
        <Board fen={fen} orientation="w" lastMove={last} />
        <div className="stepper">
          <button className="round" aria-label="Jugada anterior" disabled={!ply} onClick={() => step(ply - 1)}><Icon name="left" /></button>
          <p>
            {line.moves.map((san, i) => (
              <button key={i} className={i === ply - 1 ? 'on' : ''} onClick={() => step(i + 1)}>
                {i % 2 === 0 && <small>{i / 2 + 1}.</small>}{figurine(san)}
              </button>
            ))}
          </p>
          <button className="round" aria-label="Jugada siguiente" disabled={ply === line.moves.length} onClick={() => step(ply + 1)}><Icon name="right" /></button>
        </div>
      </section>
      <section className="book-list">
        <h1>{line.name}</h1>
        {activeMission && (
          <div className="mission-banner">
            <span className="q-badge" style={{ background: QUALITY_INFO[activeMission.quality].color }}>
              {QUALITY_INFO[activeMission.quality].tag}
            </span>
            <span>
              <strong>{activeMission.name}:</strong> juégala para desbloquearla.
            </span>
          </div>
        )}
        <div className="chips" role="group" aria-label="Familias">
          {GROUPS.map((g, i) => (
            <button key={g.name} aria-pressed={i === group} onClick={() => { setGroup(i); choose(g.lines[0].name) }}>{g.name}</button>
          ))}
        </div>
        <p>{idea}</p>
        <ul>
          {lines.map((l) => {
            const reward = missionForOpening(l.name, unlockedRogueItems)
            return (
              <li key={l.name}>
                <button aria-pressed={l === line} onClick={() => choose(l.name)}>
                  <span>{l.name}</span>
                  <span className="book-badges">
                    {reward && (
                      <span className="mission-pill" style={{ background: QUALITY_INFO[reward.quality].color }}>
                        {QUALITY_INFO[reward.quality].tag}
                      </span>
                    )}
                    {played.has(l.name) && <span className="played">Jugada</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
