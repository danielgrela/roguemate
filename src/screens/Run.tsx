import { useState } from 'react'
import { Piece, Points } from '../components/ui.tsx'
import { MAX_ELO, MIN_ELO } from '../lib/bot.ts'
import { LAST_RANK, MODS, rankElo, relicById, type RelicId, type Rival, type Run } from '../lib/rogue.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

function sitDown(rival: Rival, column: number) {
  const profile = useProfile.getState()
  const ambush = !!profile.run?.relics.includes('ambush')
  const config = buildConfig({ mode: 'run', rival, color: Math.random() < 0.5 ? 'w' : 'b', ambush })
  profile.chooseRival(column)
  useGame.getState().start(config)
  go('partida')
}

function Ladder({ run, selected, onSelect }: { run: Run; selected: number; onSelect: (i: number) => void }) {
  const ranks = Array.from({ length: LAST_RANK }, (_, i) => LAST_RANK - i)
  const choosing = run.stage === 'choose'
  return (
    <div className="ladder" aria-label={`Fila ${run.rank} de ${LAST_RANK}`}>
      {ranks.map((rank) => {
        const done = run.path[rank - 1]
        const current = rank === run.rank && !done
        const boss = rank === 4 || rank === LAST_RANK
        return (
          <div key={rank} className={`ladder-row${current ? ' current' : ''}${done ? ' done' : ''}${boss ? ' boss' : ''}`}>
            <span className="ladder-rank">{rank}</span>
            {(boss ? [0] : [0, 1]).map((col) => {
              const dark = (rank + col) % 2 === 1
              const className = `ladder-cell ${dark ? 'dark' : 'light'}`
              if (current && run.stage !== 'lost') {
                const rival = run.options[col]
                return (
                  <button key={col} className={className} aria-pressed={selected === col} disabled={!choosing} onClick={() => onSelect(col)}>
                    <Piece type={rival.piece} size={52} />
                    <span className="ladder-name">{rival.name}</span>
                    <span className="ladder-elo">{rival.elo}</span>
                    {rival.mods.length > 0 && <span className="ladder-mod">{rival.mods.map((m) => MODS[m].name).join(', ')}</span>}
                  </button>
                )
              }
              return (
                <div key={col} className={className}>
                  {done?.column === col && <><Piece type="p" color="w" size={38} /><span className="ladder-name">{done.name}</span></>}
                  {rank === 1 && run.rank === 0 && col === 0 && <Piece type="p" color="w" size={46} />}
                  {!done && boss && <><Piece type={rank === 4 ? 'q' : 'k'} color="w" size={38} /><span className="ladder-name">Jefe</span></>}
                  {!done && !boss && col === 1 && <span className="ladder-elo">{rankElo(run.baseElo, rank)}</span>}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

function Relics({ relics }: { relics: RelicId[] }) {
  if (!relics.length) return null
  return (
    <>
      <h3>Reliquias</h3>
      <ul className="relics">
        {relics.map((id, i) => {
          const r = relicById(id)
          return <li key={i}><span className="relic-icon" aria-hidden="true">{r.icon}</span><span><strong>{r.name}.</strong> {r.text}</span></li>
        })}
      </ul>
    </>
  )
}

function StartPanel() {
  const { rating, stats, startRun } = useProfile()
  const [base, setBase] = useState(Math.max(MIN_ELO, Math.round((rating - 150) / 50) * 50))
  const max = Math.min(2500, MAX_ELO)
  return (
    <>
      <h1>Lleva tu peón hasta la octava</h1>
      <p>Ocho rivales, cada uno más fuerte que el anterior. Tras cada victoria te llevas una reliquia; tras cada derrota pierdes una vida. Los puntos que ganes son tuyos aunque caigas.</p>
      <label className="field">
        <span>ELO del primer rival <strong>{base}</strong></span>
        <input type="range" min={MIN_ELO} max={max} step={50} value={base} onChange={(e) => setBase(Number(e.target.value))} />
        <span className="muted">Tu nivel es {rating}. El jefe final jugará con {Math.min(MAX_ELO, rankElo(base, LAST_RANK) + MODS.boss.elo)}.</span>
      </label>
      <button className="btn primary big" onClick={() => startRun(base)}>Empezar la escalada</button>
      {stats.bestRank > 0 && <p className="muted">Lo más lejos que has llegado: fila {stats.bestRank}. Coronaciones: {stats.crowns}.</p>}
    </>
  )
}

const PREVIEW: Run = { rank: 0, lives: 3, baseElo: 600, relics: [], stage: 'lost', options: [], offers: [], earned: 0, path: [], column: 0 }

export function RunScreen() {
  const { run, abandonRun, takeRelic, rating } = useProfile()
  const gameActive = useGame((s) => !!s.config && s.config.mode === 'run' && s.status !== 'idle')
  const freeActive = useGame((s) => s.config?.mode === 'free' && (s.status === 'playing' || s.status === 'mated'))
  const [selected, setSelected] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const column = run && selected < run.options.length ? selected : 0
  const rival = run?.options[column]

  let panel
  if (!run) panel = <StartPanel />
  else if (run.stage === 'won' || run.stage === 'lost') {
    panel = (
      <>
        <h1>{run.stage === 'won' ? 'Tu peón ha coronado' : `Tu peón ha caído en la fila ${run.rank}`}</h1>
        <p>{run.stage === 'won' ? 'Ocho rivales vencidos. Prueba ahora a empezar desde más arriba.' : 'Gasta lo ganado en mejoras: la próxima escalada empezará con ventaja.'}</p>
        <Points value={run.earned} big />
        <Relics relics={run.relics} />
        <div className="actions">
          <button className="btn primary" onClick={abandonRun}>Nueva escalada</button>
          <button className="btn" onClick={() => go('mejoras')}>Ver mejoras</button>
        </div>
      </>
    )
  } else if (run.stage === 'relic') {
    panel = (
      <>
        <h1>Elige una reliquia</h1>
        <p>Te acompañará hasta que acabe esta escalada.</p>
        <div className="offers">
          {run.offers.map((id) => {
            const r = relicById(id)
            return (
              <button key={id} className="offer" onClick={() => { takeRelic(id); setSelected(0) }}>
                <span className="relic-icon" aria-hidden="true">{r.icon}</span>
                <span><strong>{r.name}</strong><br />{r.text}</span>
              </button>
            )
          })}
        </div>
        <Relics relics={run.relics} />
      </>
    )
  } else {
    const playing = run.stage === 'playing'
    const target = playing ? run.options[run.column] : rival!
    panel = (
      <>
        <div className="run-status">
          <span className="lives" aria-label={`${run.lives} vidas`}>{'♥'.repeat(run.lives)}</span>
          <span className="muted">Ganado</span> <Points value={run.earned} />
        </div>
        {!playing && run.options.length > 1 && (
          <div className="segmented rival-tabs">
            {run.options.map((o, i) => <button key={i} aria-pressed={column === i} onClick={() => setSelected(i)}>{o.name}</button>)}
          </div>
        )}
        <h1>{target.name}</h1>
        <p className="muted">ELO {target.elo}</p>
        {target.mods.length ? (
          <ul className="mods">
            {target.mods.map((m) => <li key={m}><strong>{MODS[m].name}, ×{MODS[m].points.toLocaleString('es-ES')} puntos.</strong> {MODS[m].text}</li>)}
          </ul>
        ) : <p>Partida normal, sin condiciones.</p>}
        {freeActive ? (
          <>
            <p className="note">Tienes una partida libre a medias. Termínala para seguir con la escalada.</p>
            <button className="btn primary big" onClick={() => go('partida')}>Ir a la partida libre</button>
          </>
        ) : playing && gameActive ? (
          <button className="btn primary big" onClick={() => go('partida')}>Continuar la partida</button>
        ) : (
          <button className="btn primary big" onClick={() => sitDown(target, playing ? run.column : column)}>Jugar</button>
        )}
        <Relics relics={run.relics} />
        {leaving ? (
          <div className="actions">
            <button className="btn danger" onClick={() => { if (gameActive) useGame.getState().close(); abandonRun(); setLeaving(false) }}>Sí, dejarla</button>
            <button className="btn" onClick={() => setLeaving(false)}>Seguir</button>
          </div>
        ) : <button className="btn quiet" onClick={() => setLeaving(true)}>Dejar esta escalada</button>}
      </>
    )
  }

  return (
    <div className="run">
      <section className="run-panel">{panel}</section>
      <Ladder run={run ?? { ...PREVIEW, baseElo: Math.max(MIN_ELO, rating - 150) }} selected={column} onSelect={setSelected} />
    </div>
  )
}
