import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { Pedestal, Stairs } from '../components/Stairs.tsx'
import { Piece, Points } from '../components/ui.tsx'
import { MAX_ELO, MIN_ELO, PERSONALITIES } from '../lib/bot.ts'
import { eloPresets, recommendedElo, type RecommendMode } from '../lib/calibration.ts'
import { randomRivalName, rivalTierForElo } from '../lib/rivals.ts'
import { BOSS_RULES, MODS, relicById, TIME_CONTROLS, type RelicId, type Rival, type TimeControlId } from '../lib/rogue.ts'
import { activeSynergies, CURSES, dailyDateKey, QUALITY_INFO, rogueItemById, SYNERGIES, type RogueItemId } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

const randomColor = () => (Math.random() < 0.5 ? 'w' : 'b')

export function Onboarding() {
  const levels: [string, number][] = [['Estoy aprendiendo', 400], ['Juego a veces', 800], ['Juego bastante', 1200], ['Juego en club', 1600]]
  const startCalibration = (rating: number) => {
    const config = buildConfig({
      mode: 'calibration',
      rival: { name: 'Calibración', piece: 'n', elo: rating, mods: [] },
      color: randomColor(),
    })
    useGame.getState().start(config)
    go('partida')
  }
  return (
    <main className="home">
      <section className="home-text">
        <h1 className="huge">ChessRun</h1>
        <p>Sube la escalera, peldaño a peldaño, a base de ajedrez.</p>
        <h2>¿Cómo juegas?</h2>
        <p>Empezarás con una partida sin reloj ni ayudas que ajustará tu ELO inicial en vivo (puedes saltarla en cualquier momento).</p>
        <div className="choices">
          {levels.map(([title, rating]) => (
            <button key={rating} className="choice" onClick={() => startCalibration(rating)}>
              {title}
              <small>Nivel inicial orientativo: {rating} ELO</small>
            </button>
          ))}
        </div>
      </section>
      <Stairs position={0} />
    </main>
  )
}

function EloPresets({
  mode,
  rating,
  timeLabel,
  value,
  onChange,
}: {
  mode: RecommendMode
  rating: number
  timeLabel?: string
  value: number
  onChange: (elo: number) => void
}) {
  const rec = recommendedElo(mode, rating)
  const presets = eloPresets(mode, rating).filter((p) => p.id === 'recommended' || p.elo !== rec)
  return (
    <div className="time-picker">
      <span className="time-picker-label">
        Recomendado según tu ELO{timeLabel ? ` en ${timeLabel}` : ''} ({rating})
      </span>
      <div className="chips" role="group" aria-label="Nivel recomendado">
        {presets.map((p) => (
          <button key={p.id} aria-pressed={value === p.elo} onClick={() => onChange(p.elo)}>
            {p.label} · {p.elo}
          </button>
        ))}
      </div>
    </div>
  )
}

function sitDown(rival: Rival, column: number, minutes: number, increment: number, timeControl: TimeControlId) {
  const profile = useProfile.getState()
  const config = buildConfig({
    mode: 'run',
    rival,
    color: randomColor(),
    minutes,
    increment,
    timeControl: rival.mods.includes('blitz') ? 'blitz5' : timeControl,
    ambush: !!profile.run?.relics.includes('ambush'),
  })
  profile.chooseRival(column)
  useGame.getState().start(config)
  go('partida')
}

function TimePicker({ value, onChange, forcedNote }: { value: number; onChange: (i: number) => void; forcedNote?: string }) {
  return (
    <div className="time-picker">
      <span className="time-picker-label">{forcedNote ?? 'Ritmo de partida'}</span>
      {!forcedNote && (
        <div className="chips" role="group" aria-label="Ritmo de partida">
          {TIME_CONTROLS.map((tc, i) => (
            <button key={tc.id} aria-pressed={value === i} onClick={() => onChange(i)}>
              {tc.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Relics({ relics }: { relics: RelicId[] }) {
  if (!relics.length) return null
  return (
    <details className="relics">
      <summary aria-label="Tus reliquias">{relics.map((id, i) => <span key={i} className="token"><Icon name={relicById(id).icon} size={18} /></span>)}</summary>
      <ul>{relics.map((id, i) => <li key={i}><strong>{relicById(id).name}.</strong> {relicById(id).text}</li>)}</ul>
    </details>
  )
}

function RunItems({ items }: { items: RogueItemId[] }) {
  if (!items.length) return null
  return (
    <details className="relics">
      <summary aria-label="Pasivos de la run">
        {items.map((id, i) => {
          const item = rogueItemById(id)
          return (
            <span key={i} className="token sprite-token" style={{ borderColor: QUALITY_INFO[item.quality].color }}>
              <ItemSprite sprite={item.sprite} size={24} />
            </span>
          )
        })}
      </summary>
      <ul>
        {items.map((id, i) => {
          const item = rogueItemById(id)
          return (
            <li key={i}>
              <ItemSprite sprite={item.sprite} size={20} />{' '}
              <strong>{item.name}.</strong> {item.text}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function Climb({ clock, setClock }: { clock: number; setClock: (i: number) => void }) {
  const { run, ratings, startRun, abandonRun, takeRelic } = useProfile(
    useShallow((p) => ({
      run: p.run, ratings: p.ratings, startRun: p.startRun, abandonRun: p.abandonRun, takeRelic: p.takeRelic,
    })),
  )
  const tc = TIME_CONTROLS[clock]
  const rating = ratings[tc.id]
  const inGame = useGame((s) => s.config?.mode === 'run' && s.status !== 'idle')
  const [selected, setSelected] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const rec = recommendedElo('run', rating)
  const [base, setBase] = useState(rec)
  useEffect(() => {
    setBase(rec)
  }, [rec])

  if (!run) {
    return (
      <>
        <h1 className="huge">Escalada</h1>
        <p>8 peldaños. 3 vidas.</p>
        <EloPresets mode="run" rating={rating} timeLabel={tc.label} value={base} onChange={setBase} />
        <button className="btn primary big" onClick={() => startRun(base)}>Empezar</button>
        <details className="options">
          <summary>Inicio: {base} ELO{base === rec ? ' · Recomendado' : ''}</summary>
          <input type="range" aria-label="ELO inicial" min={MIN_ELO} max={2500} step={50} value={base} onChange={(e) => setBase(Number(e.target.value))} />
        </details>
      </>
    )
  }
  if (run.stage === 'won' || run.stage === 'lost') {
    return (
      <>
        <h1 className="huge">{run.stage === 'won' ? 'Coronado' : 'Fin de la escalada'}</h1>
        <p>{run.stage === 'won' ? '8 de 8.' : `Peldaño ${run.path.length} de 8.`}</p>
        <Points value={run.earned} big />
        <button className="btn primary big" onClick={() => startRun(base)}>Nueva escalada</button>
      </>
    )
  }
  if (run.stage === 'relic') {
    return (
      <>
        <h1>Elige una reliquia</h1>
        <div className="choices">
          {run.offers.map((id) => {
            const r = relicById(id)
            return (
              <button key={id} className="choice with-icon" onClick={() => { takeRelic(id); setSelected(0) }}>
                <span className="token"><Icon name={r.icon} /></span>
                <span>{r.name}<small>{r.text}</small></span>
              </button>
            )
          })}
        </div>
      </>
    )
  }

  const playing = run.stage === 'playing'
  const column = playing ? run.column : Math.min(selected, run.options.length - 1)
  const rival = run.options[column]
  const mod = rival.mods[0]
  return (
    <>
      <div className="title-row">
        <h1>{playing ? `Contra ${rival.name}` : run.options.length > 1 ? 'Elige rival' : 'Te espera un jefe'}</h1>
        <div className="lives" role="img" aria-label={`${run.lives} vidas`}>
          {Array.from({ length: run.lives }, (_, i) => <Icon key={i} name="heart" />)}
        </div>
      </div>
      {!playing && (
        <div className="rivals">
          {run.options.map((o, i) => (
            <button key={i} className="rival" aria-pressed={i === column} onClick={() => setSelected(i)}>
              <Piece type={o.piece} size={64} />
              <strong>{o.name}</strong>
              <span>{o.elo}</span>
            </button>
          ))}
        </div>
      )}
      <p className="condition">
        {mod ? <><strong>{MODS[mod].name} ×{MODS[mod].points.toLocaleString('es-ES')}.</strong> {MODS[mod].text}</> : 'Sin modificadores.'}
      </p>
      {rival.bossRule && (
        <p className="curse-strip"><strong>Regla de jefe — {BOSS_RULES[rival.bossRule].name}:</strong> {BOSS_RULES[rival.bossRule].text}</p>
      )}
      {!playing && (
        <TimePicker
          value={clock}
          onChange={setClock}
          forcedNote={rival.mods.includes('blitz') ? 'Contrarreloj (5 min)' : undefined}
        />
      )}
      <button
        className="btn primary big"
        onClick={() => (playing && inGame
          ? go('partida')
          : sitDown(rival, column, TIME_CONTROLS[clock].minutes, TIME_CONTROLS[clock].increment, TIME_CONTROLS[clock].id))}
      >
        {playing && inGame ? 'Continuar' : 'Jugar'}
      </button>
      <Relics relics={run.relics} />
      {leaving ? (
        <p className="confirm">¿Empezar nueva escalada?
          <button className="link" onClick={() => { if (inGame) useGame.getState().close(); abandonRun(); setLeaving(false) }}>Sí</button>
          <button className="link" onClick={() => setLeaving(false)}>No</button>
        </p>
      ) : <button className="link" onClick={() => setLeaving(true)}>Nueva escalada</button>}
    </>
  )
}

function Roguelike({ clock, setClock }: { clock: number; setClock: (i: number) => void }) {
  const {
    roguelikeRun, ratings, stats, startRoguelikeRun, enterRoguelikeRound, abandonRoguelikeRun,
    campfireHeal, campfireBuyReroll, campfireBuyItem, campfirePickBoss, leaveCampfire,
  } = useProfile(
    useShallow((p) => ({
      roguelikeRun: p.roguelikeRun,
      ratings: p.ratings,
      stats: p.stats,
      startRoguelikeRun: p.startRoguelikeRun,
      enterRoguelikeRound: p.enterRoguelikeRound,
      abandonRoguelikeRun: p.abandonRoguelikeRun,
      campfireHeal: p.campfireHeal,
      campfireBuyReroll: p.campfireBuyReroll,
      campfireBuyItem: p.campfireBuyItem,
      campfirePickBoss: p.campfirePickBoss,
      leaveCampfire: p.leaveCampfire,
    })),
  )
  const tc = TIME_CONTROLS[clock]
  const rating = ratings[tc.id]
  const inGame = useGame((s) => s.config?.mode === 'roguelike' && s.status !== 'idle')
  const rec = recommendedElo('roguelike', rating)
  const [base, setBase] = useState(rec)
  useEffect(() => {
    setBase(rec)
  }, [rec])
  const [leaving, setLeaving] = useState(false)
  const today = dailyDateKey()
  const dailyDone = stats.dailyBest?.date === today ? stats.dailyBest.round : null

  if (!roguelikeRun) {
    return (
      <>
        <h1 className="huge">Roguelike</h1>
        <p>
          Rondas infinitas con objetos y maldiciones. <strong>Sin ELO ni fichas globales.</strong>
          {stats.bestRogueRound > 0 && <> Récord: <strong>{stats.bestRogueRound}</strong>.</>}
        </p>
        <EloPresets mode="roguelike" rating={rating} value={base} onChange={setBase} />
        <div className="row">
          <button className="btn primary big" onClick={() => startRoguelikeRun(base)}>Empezar run</button>
          <button className="btn big" onClick={() => startRoguelikeRun(base, { isDaily: true })}>
            Reto diario{dailyDone !== null ? ` (${dailyDone})` : ''}
          </button>
        </div>
        <details className="options">
          <summary>Inicio: {base} ELO{base === rec ? ' · Recomendado' : ''}</summary>
          <input type="range" aria-label="ELO inicial" min={MIN_ELO} max={2500} step={50} value={base} onChange={(e) => setBase(Number(e.target.value))} />
        </details>
      </>
    )
  }

  if (roguelikeRun.stage === 'lost') {
    return (
      <>
        <h1 className="huge">Fin de la run</h1>
        <p>
          {roguelikeRun.roundsWon} {roguelikeRun.roundsWon === 1 ? 'ronda' : 'rondas'}
          {roguelikeRun.isDaily ? ' · Reto diario' : ''}.
          {stats.bestRogueRound > 0 && ` Récord: ${stats.bestRogueRound}.`}
        </p>
        <div className="row">
          <button className="btn primary big" onClick={() => startRoguelikeRun(base)}>Nueva run</button>
          <button className="btn big" onClick={() => startRoguelikeRun(base, { isDaily: true })}>Reto diario</button>
        </div>
      </>
    )
  }

  if (roguelikeRun.stage === 'shop' && roguelikeRun.shop) {
    const { shop } = roguelikeRun
    if (shop.bossOffers?.length) {
      return (
        <>
          <h1>Botín de Jefe</h1>
          <p className="condition">Elige 1 recompensa gratis (Q3–Q4).</p>
          <div className="choices">
            {shop.bossOffers.map((id) => {
              const item = rogueItemById(id)
              const q = QUALITY_INFO[item.quality]
              return (
                <button key={id} className="choice with-icon draft-card" onClick={() => campfirePickBoss(id)}>
                  <span className="token sprite-token" style={{ borderColor: q.color }}>
                    <ItemSprite sprite={item.sprite} size={34} />
                  </span>
                  <span className="draft-body">
                    <span className="draft-meta">
                      <span className="q-badge" style={{ background: q.color }}>{q.tag}</span>
                    </span>
                    <strong>{item.name}</strong>
                    <small>{item.text}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )
    }
    return (
      <>
        <div className="title-row">
          <h1>Hoguera</h1>
          <span className="gold-tag">Oro: <strong>{roguelikeRun.gold}</strong></span>
        </div>
        <div className="choices">
          <button
            className="choice with-icon"
            disabled={!!shop.healed || roguelikeRun.gold < shop.healCost || roguelikeRun.lives >= 4}
            onClick={campfireHeal}
          >
            <span className="token sprite-token"><ItemSprite sprite="heart" size={30} /></span>
            <span>+1 vida<small>{shop.healed ? 'Comprado' : `${shop.healCost} oro`}</small></span>
          </button>
          <button
            className="choice with-icon"
            disabled={!!shop.rerollBought || roguelikeRun.gold < shop.rerollCost}
            onClick={campfireBuyReroll}
          >
            <span className="token sprite-token"><ItemSprite sprite="die" size={30} /></span>
            <span>+1 Reroll<small>{shop.rerollBought ? 'Comprado' : `${shop.rerollCost} oro`}</small></span>
          </button>
          {shop.items.map((entry) => {
            const item = rogueItemById(entry.id)
            const q = QUALITY_INFO[item.quality]
            return (
              <button
                key={entry.id}
                className="choice with-icon draft-card"
                disabled={!!entry.bought || roguelikeRun.gold < entry.cost}
                onClick={() => campfireBuyItem(entry.id)}
              >
                <span className="token sprite-token" style={{ borderColor: q.color }}>
                  <ItemSprite sprite={item.sprite} size={32} />
                </span>
                <span className="draft-body">
                  <span className="draft-meta">
                    <span className="q-badge" style={{ background: q.color }}>{q.tag}</span>
                    <span className="scope-tag">{entry.bought ? 'Comprado' : `${entry.cost} oro`}</span>
                  </span>
                  <strong>{item.name}</strong>
                  <small>{item.text}</small>
                </span>
              </button>
            )
          })}
        </div>
        <button className="btn primary big" onClick={leaveCampfire}>Siguiente ronda</button>
      </>
    )
  }

  const playing = roguelikeRun.stage === 'playing'
  const { rival } = roguelikeRun
  const curse = roguelikeRun.curse ? CURSES[roguelikeRun.curse] : null
  const pers = rival.personality ? PERSONALITIES[rival.personality] : null
  const synergies = activeSynergies(roguelikeRun.runItems)

  const playRound = () => {
    if (playing && inGame) return go('partida')
    const { id, minutes, increment } = TIME_CONTROLS[clock]
    const config = buildConfig({
      mode: 'roguelike',
      rival,
      color: randomColor(),
      minutes,
      increment,
      timeControl: id,
      round: roguelikeRun.round,
      curse: roguelikeRun.curse,
      isBoss: roguelikeRun.isBoss,
    })
    enterRoguelikeRound()
    useGame.getState().start(config)
    go('partida')
  }

  return (
    <>
      <div className="title-row">
        <h1>{roguelikeRun.isBoss ? `Jefe · R${roguelikeRun.round}` : `Ronda ${roguelikeRun.round}`}{roguelikeRun.isDaily ? ' · Diario' : ''}</h1>
        <div className="lives" role="img" aria-label={`${roguelikeRun.lives} vidas`}>
          {Array.from({ length: roguelikeRun.lives }, (_, i) => <Icon key={i} name="heart" />)}
        </div>
      </div>
      <div className="rivals">
        <div className="rival" aria-pressed="true">
          <Piece type={rival.piece} size={64} />
          <strong>{rival.name}</strong>
          <span>{rival.elo} ELO{pers ? ` · ${pers.name}` : ''}</span>
        </div>
      </div>
      {rival.bossRule && (
        <p className="curse-strip"><strong>Regla de jefe — {BOSS_RULES[rival.bossRule].name}:</strong> {BOSS_RULES[rival.bossRule].text}</p>
      )}
      {curse && <p className="curse-strip"><strong>Maldición — {curse.name}:</strong> {curse.text}</p>}
      <p className="condition">
        Sin ELO · {roguelikeRun.gold} oro{roguelikeRun.rerolls > 0 ? ` · ${roguelikeRun.rerolls} reroll` : ''}
        {roguelikeRun.runItems.includes('d6') ? ' · D6' : ''}
      </p>
      {synergies.length > 0 && (
        <p className="synergy-strip">
          Sinergias: {synergies.map((k) => `${SYNERGIES[k].name} (${SYNERGIES[k].text})`).join(' · ')}
        </p>
      )}
      {!playing && <TimePicker value={clock} onChange={setClock} forcedNote={roguelikeRun.curse === 'blitz3' ? 'Maldición: 3 min' : undefined} />}
      <button className="btn primary big" onClick={playRound}>
        {playing && inGame ? 'Continuar' : `Jugar ronda ${roguelikeRun.round}`}
      </button>
      <RunItems items={roguelikeRun.runItems} />
      {leaving ? (
        <p className="confirm">¿Empezar nueva run?
          <button className="link" onClick={() => { if (inGame) useGame.getState().close(); abandonRoguelikeRun(); setLeaving(false) }}>Sí</button>
          <button className="link" onClick={() => setLeaving(false)}>No</button>
        </p>
      ) : <button className="link" onClick={() => setLeaving(true)}>Nueva run</button>}
    </>
  )
}

function Free({
  rating,
  timeLabel,
  elo,
  setElo,
  clock,
  setClock,
}: {
  rating: number
  timeLabel: string
  elo: number
  setElo: (n: number) => void
  clock: number
  setClock: (i: number) => void
}) {
  const [color, setColor] = useState<'w' | 'b' | 'random'>('random')
  const [pure, setPure] = useState(false)
  const [localPvp, setLocalPvp] = useState(false)
  const tier = rivalTierForElo(elo)
  const [rivalName, setRivalName] = useState(() => randomRivalName(elo))
  useEffect(() => {
    setRivalName(randomRivalName(elo))
  }, [tier.upTo])
  const start = () => {
    const { id, minutes, increment } = TIME_CONTROLS[clock]
    useGame.getState().start(buildConfig({
      mode: 'free',
      rival: { name: localPvp ? '2 jugadores' : rivalName, piece: localPvp ? 'k' : tier.piece, elo, mods: [] },
      color: localPvp ? 'w' : (color === 'random' ? randomColor() : color),
      minutes,
      increment,
      timeControl: id,
      pure: localPvp ? true : pure,
      localPvp,
    }))
    go('partida')
  }
  return (
    <>
      <h1 className="huge">{localPvp ? '2 jugadores' : rivalName}</h1>
      <div className="segmented" role="group" aria-label="Tipo de rival">
        <button aria-pressed={!localPvp} onClick={() => setLocalPvp(false)}>Contra bot</button>
        <button aria-pressed={localPvp} onClick={() => setLocalPvp(true)}>2 jugadores local</button>
      </div>
      {!localPvp && (
        <>
          <label className="elo">
            <strong>{elo}</strong>
            <input type="range" aria-label="ELO del rival" min={MIN_ELO} max={MAX_ELO} step={10} value={elo} onChange={(e) => setElo(Number(e.target.value))} />
          </label>
          <EloPresets mode="free" rating={rating} timeLabel={timeLabel} value={elo} onChange={setElo} />
        </>
      )}
      <TimePicker value={clock} onChange={setClock} />
      <button className="btn primary big" onClick={start}>Jugar</button>
      {!localPvp && (
        <details className="options">
          <summary>Opciones</summary>
          <div className="segmented" role="group" aria-label="Tus piezas">
            {([['w', 'Blancas'], ['random', 'Al azar'], ['b', 'Negras']] as const).map(([id, label]) => (
              <button key={id} aria-pressed={color === id} onClick={() => setColor(id)}>{label}</button>
            ))}
          </div>
          <label className="check"><input type="checkbox" checked={pure} onChange={(e) => setPure(e.target.checked)} />Sin ayudas (+30 % fichas)</label>
        </details>
      )}
    </>
  )
}

type HomeMode = 'run' | 'roguelike' | 'free'
const isHomeMode = (v?: string): v is HomeMode => v === 'run' || v === 'roguelike' || v === 'free'

export function HomeScreen({ tab }: { tab?: string }) {
  const { run, roguelikeRun, ratings } = useProfile(
    useShallow((p) => ({ run: p.run, roguelikeRun: p.roguelikeRun, ratings: p.ratings })),
  )
  const game = useGame((s) => (s.status === 'playing' || s.status === 'mated' ? s.config : null))
  const [mode, setMode] = useState<HomeMode>(isHomeMode(tab) ? tab : isHomeMode(game?.mode) ? game.mode : 'run')
  useEffect(() => {
    if (isHomeMode(tab)) setMode(tab)
  }, [tab])
  const [clock, setClock] = useState(2) // Rápida 10 por defecto
  const tc = TIME_CONTROLS[clock]
  const tcRating = ratings[tc.id]
  const recFree = recommendedElo('free', tcRating)
  const [elo, setElo] = useState(recFree)
  useEffect(() => {
    setElo(recFree)
  }, [recFree])
  // Solo puede haber una partida abierta; las otras modalidades esperan a que se cierre.
  const busy = game && game.mode !== mode ? game : mode === 'free' ? game : null
  const active = run?.stage === 'choose' || run?.stage === 'playing'

  return (
    <div className="home">
      <section className="home-text">
        <div className="modes" role="group" aria-label="Modo de juego">
          <button aria-pressed={mode === 'run'} onClick={() => setMode('run')}>Escalada</button>
          <button aria-pressed={mode === 'roguelike'} onClick={() => setMode('roguelike')}>Roguelike</button>
          <button aria-pressed={mode === 'free'} onClick={() => setMode('free')}>Partida normal</button>
        </div>
        {busy ? (
          <>
            <h1 className="huge">Tienes una partida a medias</h1>
            <p>Contra {busy.rival.name}.</p>
            <button className="btn primary big" onClick={() => go('partida')}>Continuar</button>
          </>
        ) : mode === 'run' ? (
          <Climb clock={clock} setClock={setClock} />
        ) : mode === 'roguelike' ? (
          <Roguelike clock={clock} setClock={setClock} />
        ) : (
          <Free rating={tcRating} timeLabel={tc.label} elo={elo} setElo={setElo} clock={clock} setClock={setClock} />
        )}
      </section>
      {mode === 'run' ? (
        <Stairs position={run?.path.length ?? 0} rival={active ? run!.options[0].piece : undefined} fallen={run?.stage === 'lost'} />
      ) : mode === 'roguelike' ? (
        <Pedestal type={roguelikeRun?.rival.piece ?? 'q'} />
      ) : (
        <Pedestal type={rivalTierForElo(elo).piece} />
      )}
    </div>
  )
}
