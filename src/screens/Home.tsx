import { useEffect, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon, type IconName } from '../components/Icon.tsx'
import { BackupReminder, RestoreButton } from '../components/Backup.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import type { SpriteName } from '../lib/itemSprites.ts'
import { ItemChoice, ItemList } from '../components/RogueItem.tsx'
import { Panes, type SectionProps } from '../components/Pager.tsx'
import { Pedestal, Stairs } from '../components/Stairs.tsx'
import { ConfirmLink, Fold, Piece, Points, Tabs } from '../components/ui.tsx'
import { MIN_ELO, PERSONALITIES } from '../lib/bot.ts'
import { CALIBRATION_MIN_MOVES, eloPresets, modeMaxElo, recommendedElo, type RecommendMode } from '../lib/calibration.ts'
import { chess960Fen, SAVE_SCENARIOS, type SaveScenario } from '../lib/chess960.ts'
import { randomRivalName, rivalTierForElo } from '../lib/rivals.ts'
import { BASE_LIVES, BOSS_RULES, MODS, relicById, TIME_CONTROLS, type Rival } from '../lib/rogue.ts'
import {
  activeSynergies, CURSES, dailyDateKey, normalizeSeedCode, ROGUE_CLASS_LIST, ROGUE_CLASSES, SYNERGIES,
  type RogueClassId,
} from '../lib/roguelike.ts'
import { HOME_TABS, type HomeTab } from '../lib/pages.ts'
import { timeControlLabel } from '../lib/i18n.ts'
import { go, goToArrival, keepArrival } from '../lib/router.ts'
import { copyLink, seedUrl } from '../lib/shareLink.ts'
import { useI18n } from '../lib/useI18n.ts'
import { buildConfig, useGame, type GameConfig } from '../store/game.ts'
import {
  getProfileEmergencySnapshot, getProfileEmergencySnapshotAsync, recoverProfileEmergencySnapshot, useProfile,
  type ProfileEmergencySnapshot,
} from '../store/profile.ts'

const randomColor = () => (Math.random() < 0.5 ? 'w' : 'b')

export function Onboarding() {
  const { t } = useI18n()
  const [emergency, setEmergency] = useState<ProfileEmergencySnapshot | null>(() => getProfileEmergencySnapshot())
  useEffect(() => {
    let active = true
    void getProfileEmergencySnapshotAsync().then((snap) => {
      if (active) setEmergency(snap)
    })
    return () => { active = false }
  }, [])
  const levels: [string, number][] = [
    [t('welcome.l1'), 400],
    [t('welcome.l2'), 800],
    [t('welcome.l3'), 1200],
    [t('welcome.l4'), 1600],
  ]
  const [level, setLevel] = useState<number | null>(null)
  const [badFile, setBadFile] = useState(false)
  const startCalibration = (rating: number) => {
    const config = buildConfig({
      mode: 'calibration',
      rival: { name: 'Calibración', piece: 'n', elo: rating, mods: [] },
      color: randomColor(),
    })
    keepArrival()
    useGame.getState().start(config)
    go('partida')
  }
  const skipCalibration = (rating: number) => {
    keepArrival()
    useProfile.getState().onboard(rating)
    goToArrival()
  }
  if (level !== null) {
    return (
      <main className="home welcome">
        <section className="home-text">
          <h1>{t('welcome.testQuestion')}</h1>
          <p>{t('welcome.testText', { n: CALIBRATION_MIN_MOVES })}</p>
          <button className="btn primary big" onClick={() => startCalibration(level)}>{t('welcome.testYes')}</button>
          <button className="btn" onClick={() => skipCalibration(level)}>{t('welcome.testNo', { n: level })}</button>
          <button className="link" onClick={() => setLevel(null)}>{t('welcome.changeLevel')}</button>
        </section>
        <Stairs position={0} />
      </main>
    )
  }
  return (
    <main className="home welcome">
      <section className="home-text">
        <h1 className="huge">ChessRun</h1>
        <p>{t('welcome.subtitle')}</p>
        <h2>{t('welcome.question')}</h2>
        <div className="choices">
          {levels.map(([title, rating]) => (
            <button key={rating} className="choice" onClick={() => setLevel(rating)}>
              {title}
              <small>{t('welcome.approxElo', { n: rating })}</small>
            </button>
          ))}
        </div>
        {emergency && (
          <button className="link" onClick={() => recoverProfileEmergencySnapshot()}>
            {t('profile.emergencyRecover')} ({emergency.rating} ELO)
          </button>
        )}
        <RestoreButton className="link" label={t('backup.have')} onResult={(ok) => setBadFile(!ok)} />
        {badFile && <p role="alert">{t('profile.restoreError')}</p>}
      </section>
      <Stairs position={0} />
    </main>
  )
}

interface LevelProps {
  mode: RecommendMode
  rating: number
  value: number
  onChange: (elo: number) => void
}

function LevelPresets({ mode, rating, value, onChange }: LevelProps) {
  const rec = recommendedElo(mode, rating)
  return (
    <div className="tiles" role="group" aria-label="Nivel del rival">
      {eloPresets(mode, rating).filter((p) => p.id === 'recommended' || p.elo !== rec).map((p) => (
        <button key={p.id} aria-pressed={value === p.elo} onClick={() => onChange(p.elo)}>
          {p.label}<strong>{p.elo}</strong>
        </button>
      ))}
    </div>
  )
}

function LevelSlider({ mode, value, onChange }: Omit<LevelProps, 'rating'>) {
  const { t } = useI18n()
  return (
    <label className="slider">
      <span>{t('common.exactLevel')}</span><strong>{value} ELO</strong>
      <input type="range" min={MIN_ELO} max={modeMaxElo(mode)} step={mode === 'free' ? 10 : 50} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

interface ClockProps {
  clock: number
  setClock: (i: number) => void
}

function ClockPicker({ clock, setClock }: ClockProps) {
  const { lang, t } = useI18n()
  return (
    <label className="field">
      <span>{t('common.pace')}</span>
      <select value={clock} onChange={(e) => setClock(Number(e.target.value))}>
        {TIME_CONTROLS.map((tc, i) => <option key={tc.id} value={i}>{timeControlLabel(lang, tc.id, tc.label)}</option>)}
      </select>
    </label>
  )
}

function Lives({ count }: { count: number }) {
  return (
    <div className="lives" role="img" aria-label={`${count} vidas`}>
      {Array.from({ length: count }, (_, i) => <Icon key={i} name="heart" />)}
    </div>
  )
}

function Rule({ icon, name, children }: { icon: IconName; name: string; children: ReactNode }) {
  return <li><Icon name={icon} size={22} /><p><strong>{name}.</strong> {children}</p></li>
}

const factor = (n: number) => `×${n.toLocaleString('es-ES')}`

function sitDown(rival: Rival, column: number, clock: number) {
  const profile = useProfile.getState()
  const { id, minutes, increment } = TIME_CONTROLS[clock]
  const config = buildConfig({
    mode: 'run',
    rival,
    color: randomColor(),
    minutes,
    increment,
    timeControl: rival.mods.includes('blitz') ? 'blitz5' : id,
    ambush: !!profile.run?.relics.includes('ambush'),
  })
  profile.chooseRival(column)
  useGame.getState().start(config)
  go('partida')
}

/** Nivel inicial de una escalada: sigue al recomendado hasta que se elige otro. */
function useBaseElo(mode: RecommendMode, rating: number) {
  const rec = recommendedElo(mode, rating)
  const [base, setBase] = useState(rec)
  useEffect(() => setBase(rec), [rec])
  return [base, setBase] as const
}

function Climb({ clock, setClock }: ClockProps) {
  const { lang, t } = useI18n()
  const { run, ratings, hearts, startRun, takeRelic } = useProfile(
    useShallow((p) => ({
      run: p.run, ratings: p.ratings, hearts: p.upgrades.heart, startRun: p.startRun, takeRelic: p.takeRelic,
    })),
  )
  const rating = ratings[TIME_CONTROLS[clock].id]
  const inGame = useGame((s) => s.config?.mode === 'run' && s.status !== 'idle')
  const [selected, setSelected] = useState(0)
  const [base, setBase] = useBaseElo('run', rating)

  if (!run) {
    return (
      <>
        <h1 className="huge">{t('home.climb.title')}</h1>
        <p>{lang === 'en' ? `Beat 8 rivals. ${BASE_LIVES + hearts} lives.` : `Ocho rivales. ${BASE_LIVES + hearts} vidas.`}</p>
        <button className="btn primary big" onClick={() => startRun(base)}>{t('common.start')}</button>
        <Fold title={t('common.level')} now={`${base} ELO`}>
          <LevelPresets mode="run" rating={rating} value={base} onChange={setBase} />
          <LevelSlider mode="run" value={base} onChange={setBase} />
        </Fold>
      </>
    )
  }
  if (run.stage === 'won' || run.stage === 'lost') {
    return (
      <>
        <h1 className="huge">{run.stage === 'won' ? t('home.climb.crown') : t('home.climb.lost')}</h1>
        <p>{run.stage === 'won' ? (lang === 'en' ? '8 rivals defeated.' : 'Ocho rivales vencidos.') : t('home.climb.step', { n: run.path.length, total: 8 })}</p>
        <Points value={run.earned} big />
        <button className="btn primary big" onClick={() => startRun(base)}>{t('home.climb.newRun')}</button>
      </>
    )
  }
  if (run.stage === 'relic') {
    return (
      <>
        <h1>{t('home.climb.pickRelic')}</h1>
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
        <StartOver mode="run" />
      </>
    )
  }

  const playing = run.stage === 'playing'
  const column = playing ? run.column : Math.min(selected, run.options.length - 1)
  const rival = run.options[column]
  const choosing = !playing && run.options.length > 1
  const mod = rival.mods[0]
  const picksClock = !playing && !rival.mods.includes('blitz')
  return (
    <>
      <div className="title-row">
        <h1>{choosing ? t('home.climb.pickRival') : rival.name}</h1>
        <Lives count={run.lives} />
      </div>
      {choosing ? (
        <div className="choices" role="group" aria-label={lang === 'en' ? 'Rivals' : 'Rivales'}>
          {run.options.map((o, i) => {
            const m = o.mods[0] && MODS[o.mods[0]]
            return (
              <button key={i} className="choice with-icon" aria-pressed={i === column} onClick={() => setSelected(i)}>
                <Piece type={o.piece} size={52} />
                <span>{o.name}<small>{o.elo} ELO</small><small>{m ? <><b>{m.name}.</b> {m.text}</> : (lang === 'en' ? 'Standard.' : 'Sin condiciones.')}</small></span>
                {m && <span className="choice-note">{factor(m.points)}</span>}
              </button>
            )
          })}
        </div>
      ) : (
        <>
          <p>{mod === 'boss' && `${t('home.climb.boss')}, `}{rival.elo} ELO{mod && ` · ${factor(MODS[mod].points)}`}</p>
          {(rival.bossRule || (mod && mod !== 'boss')) && (
            <ul className="rules">
              {mod && mod !== 'boss' && <Rule icon="alert" name={MODS[mod].name}>{MODS[mod].text}</Rule>}
              {rival.bossRule && <Rule icon="crown" name={BOSS_RULES[rival.bossRule].name}>{BOSS_RULES[rival.bossRule].text}</Rule>}
            </ul>
          )}
        </>
      )}
      <button
        className="btn primary big"
        onClick={() => (playing && inGame ? go('partida') : sitDown(rival, column, clock))}
      >
        {playing && inGame ? t('common.continue') : t('common.play')}
      </button>
      <StartOver mode="run" />
      {(picksClock || run.relics.length > 0) && <Fold
        title={t('home.climb.title')}
        now={[
          !playing && (rival.mods.includes('blitz') ? '5 min' : timeControlLabel(lang, TIME_CONTROLS[clock].id, TIME_CONTROLS[clock].label)),
          run.relics.length > 0 && `${run.relics.length}`,
        ].filter(Boolean).join(', ')}
      >
        {picksClock && <ClockPicker clock={clock} setClock={setClock} />}
        {run.relics.length > 0 && (
          <ul className="rules">
            {run.relics.map((id, i) => <Rule key={i} icon={relicById(id).icon} name={relicById(id).name}>{relicById(id).text}</Rule>)}
          </ul>
        )}
      </Fold>}
    </>
  )
}

/** Tira lo que haya a medias en ese modo. La escalada cae con su partida: si no, dejarla evitaría perder una vida. */
function discard(mode: GameConfig['mode']) {
  if (useGame.getState().config?.mode === mode) useGame.getState().close()
  const profile = useProfile.getState()
  if (mode === 'run') profile.abandonRun()
  if (mode === 'roguelike') profile.abandonRoguelikeRun()
}

function StartOver({ mode }: { mode: GameConfig['mode'] }) {
  const { lang, t } = useI18n()
  const question = mode === 'run'
    ? t('home.climb.abandonQ')
    : mode === 'roguelike'
      ? t('home.rogue.abandonQ')
      : (lang === 'en' ? 'Abandon this game?' : '¿Abandonar esta partida?')
  return <ConfirmLink label={t('home.climb.abandon')} question={question} onConfirm={() => discard(mode)} />
}

function CampfireOffer({ sprite, name, text, cost, bought, disabled, onClick }: {
  sprite: SpriteName; name: string; text: string; cost: number; bought: boolean; disabled: boolean; onClick: () => void
}) {
  return (
    <button className="choice with-icon" disabled={disabled} onClick={onClick}>
      <span className="token sprite-token"><ItemSprite sprite={sprite} size={48} /></span>
      <span>{name}<small>{text}</small></span>
      <span className="choice-note">{bought ? 'Comprado' : `${cost} oro`}</span>
    </button>
  )
}

function Roguelike({ clock, setClock, initialSeed }: ClockProps & { initialSeed?: string }) {
  const { lang, t } = useI18n()
  const {
    roguelikeRun, ratings, stats, startRoguelikeRun, enterRoguelikeRound,
    campfireHeal, campfireBuyReroll, campfireBuyItem, campfirePickBoss, campfireTakeEvent, leaveCampfire,
  } = useProfile(
    useShallow((p) => ({
      roguelikeRun: p.roguelikeRun,
      ratings: p.ratings,
      stats: p.stats,
      startRoguelikeRun: p.startRoguelikeRun,
      enterRoguelikeRound: p.enterRoguelikeRound,
      campfireHeal: p.campfireHeal,
      campfireBuyReroll: p.campfireBuyReroll,
      campfireBuyItem: p.campfireBuyItem,
      campfirePickBoss: p.campfirePickBoss,
      campfireTakeEvent: p.campfireTakeEvent,
      leaveCampfire: p.leaveCampfire,
    })),
  )
  const rating = ratings[TIME_CONTROLS[clock].id]
  const inGame = useGame((s) => s.config?.mode === 'roguelike' && s.status !== 'idle')
  const [base, setBase] = useBaseElo('roguelike', rating)
  const [classId, setClassId] = useState<RogueClassId>('classic')
  const [seedInput, setSeedInput] = useState(initialSeed ? normalizeSeedCode(initialSeed) : '')
  const [copiedSeed, setCopiedSeed] = useState(false)

  useEffect(() => {
    if (initialSeed) setSeedInput(normalizeSeedCode(initialSeed))
  }, [initialSeed])

  const copySeedLink = (seed?: string) => {
    if (!seed) return
    void copyLink(seedUrl(seed)).then((copied) => {
      if (!copied) return
      setCopiedSeed(true)
      setTimeout(() => setCopiedSeed(false), 1800)
    })
  }

  if (!roguelikeRun || roguelikeRun.stage === 'lost') {
    const dailyDone = stats.dailyBest?.date === dailyDateKey() ? stats.dailyBest.round : null
    const cleanSeed = normalizeSeedCode(seedInput)
    return (
      <>
        <h1 className="huge">{roguelikeRun ? `${roguelikeRun.roundsWon} ${roguelikeRun.roundsWon === 1 ? 'ronda superada' : 'rondas superadas'}` : 'Roguelike'}</h1>
        <p>
          {!roguelikeRun && 'Rondas sin fin, con objetos y maldiciones. No afecta a tu ELO ni a tus fichas. '}
          {roguelikeRun?.isDaily && 'Reto diario. '}
          {roguelikeRun?.seed && !roguelikeRun.isDaily && <>Semilla <code>{roguelikeRun.seed}</code>. </>}
          {stats.bestRogueRound > 0 && <>Tu récord: {stats.bestRogueRound}.</>}
        </p>
        <div className="tiles described" role="group" aria-label="Estilo inicial">
          {ROGUE_CLASS_LIST.map((id) => {
            const c = ROGUE_CLASSES[id]
            return (
              <button key={id} aria-pressed={classId === id} title={c.text} onClick={() => setClassId(id)}>
                <strong>{c.name}</strong>{c.short}
              </button>
            )
          })}
        </div>
        <button className="btn primary big" onClick={() => startRoguelikeRun(base, { classId, seed: cleanSeed || undefined })}>
          {cleanSeed ? `Empezar (${cleanSeed})` : roguelikeRun ? 'Otra vez' : 'Empezar'}
        </button>
        <button className="btn" onClick={() => startRoguelikeRun(base, { isDaily: true, classId })}>
          Reto diario{dailyDone !== null ? ` (hoy: ${dailyDone})` : ''}
        </button>
        {roguelikeRun?.seed && !roguelikeRun.isDaily && (
          <button className="link" onClick={() => copySeedLink(roguelikeRun.seed)}>
            {copiedSeed ? t('common.copied') : `${t('home.rogue.seed')} ${roguelikeRun.seed}`}
          </button>
        )}
        <Fold title={lang === 'en' ? 'Level & seed' : 'Nivel y semilla'} now={cleanSeed ? `${base} · ${cleanSeed}` : `${base} ELO`}>
          <LevelPresets mode="roguelike" rating={rating} value={base} onChange={setBase} />
          <LevelSlider mode="roguelike" value={base} onChange={setBase} />
          <label className="field">
            <span>{t('home.rogue.seed')}</span>
            <input
              type="text"
              placeholder={t('home.rogue.seedPlaceholder')}
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
            />
          </label>
        </Fold>
      </>
    )
  }

  const { gold, lives } = roguelikeRun
  if (roguelikeRun.stage === 'shop' && roguelikeRun.shop) {
    const { shop } = roguelikeRun
    if (shop.bossOffers?.length) {
      return (
        <>
          <h1>Botín del jefe</h1>
          <p>Quédate con uno.</p>
          <div className="choices">
            {shop.bossOffers.map((id) => <ItemChoice key={id} id={id} onClick={() => campfirePickBoss(id)} />)}
          </div>
          <StartOver mode="roguelike" />
        </>
      )
    }
    const ev = shop.event
    const eventDisabled = !ev || !!ev.done || (!!ev.costGold && gold < ev.costGold) || (!!ev.costLife && lives <= 1)
    return (
      <>
        <div className="title-row">
          <h1>Hoguera</h1>
          <strong className="gold">{gold} oro</strong>
        </div>
        <div className="choices">
          <CampfireOffer sprite="heart" name="Una vida más" text={`Tienes ${lives}, máximo 4`} cost={shop.healCost} bought={!!shop.healed}
            disabled={!!shop.healed || gold < shop.healCost || lives >= 4} onClick={campfireHeal} />
          <CampfireOffer sprite="dice-bone" name="Cambio de objetos" text="Repite una elección de objetos" cost={shop.rerollCost} bought={!!shop.rerollBought}
            disabled={!!shop.rerollBought || gold < shop.rerollCost} onClick={campfireBuyReroll} />
          {shop.items.map((entry) => (
            <ItemChoice key={entry.id} id={entry.id} note={entry.bought ? 'Comprado' : `${entry.cost} oro`}
              disabled={!!entry.bought || gold < entry.cost} onClick={() => campfireBuyItem(entry.id)} />
          ))}
          {ev && (
            <button className="choice with-icon" disabled={eventDisabled} onClick={campfireTakeEvent}>
              <span className="token sprite-token">
                <ItemSprite sprite={ev.kind === 'blacksmith' ? 'anvil' : ev.kind === 'altar' ? 'skull' : 'crown'} size={48} />
              </span>
              <span>{ev.title}<small>{ev.text}</small></span>
              <span className="choice-note">{ev.done ? 'Hecho' : ev.actionLabel}</span>
            </button>
          )}
        </div>
        <button className="btn primary big" onClick={leaveCampfire}>Siguiente ronda</button>
        <StartOver mode="roguelike" />
      </>
    )
  }

  const playing = roguelikeRun.stage === 'playing'
  const { rival, runItems, rerolls } = roguelikeRun
  const nextItems = roguelikeRun.nextItems ?? []
  const curse = roguelikeRun.curse ? CURSES[roguelikeRun.curse] : null
  const synergies = activeSynergies(runItems)
  const activeClass = ROGUE_CLASSES[roguelikeRun.classId ?? 'classic']
  const forcedClock = roguelikeRun.curse === 'blitz3' || roguelikeRun.classId === 'clockmaker'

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
        <h1>{rival.name}</h1>
        <Lives count={lives} />
      </div>
      <p>
        Ronda {roguelikeRun.round}{roguelikeRun.isDaily && ' del reto diario'}{roguelikeRun.isBoss && ', jefe'}. {rival.elo} ELO
        {rival.personality && `, estilo ${PERSONALITIES[rival.personality].name.toLowerCase()}`}.
      </p>
      {(rival.bossRule || curse) && (
        <ul className="rules">
          {rival.bossRule && <Rule icon="crown" name={BOSS_RULES[rival.bossRule].name}>{BOSS_RULES[rival.bossRule].text}</Rule>}
          {curse && <Rule icon="alert" name={curse.name}>{curse.text}</Rule>}
        </ul>
      )}
      <button className="btn primary big" onClick={playRound}>{playing && inGame ? 'Continuar' : 'Jugar'}</button>
      <StartOver mode="roguelike" />
      <Fold
        title="Tu partida"
        now={[`${gold} oro`, runItems.length > 0 && `${runItems.length} ${runItems.length === 1 ? 'objeto' : 'objetos'}`].filter(Boolean).join(', ')}
      >
        {!playing && !forcedClock && <ClockPicker clock={clock} setClock={setClock} />}
        {roguelikeRun.classId && roguelikeRun.classId !== 'classic' && (
          <p><strong>Estilo {activeClass.name}.</strong> {activeClass.text}</p>
        )}
        {roguelikeRun.seed && (
          <p>
            Semilla <code>{roguelikeRun.seed}</code>{' '}
            <button className="link" onClick={() => copySeedLink(roguelikeRun.seed)}>
              {copiedSeed ? 'Copiado' : 'Copiar enlace'}
            </button>
          </p>
        )}
        {rerolls > 0 && <p>{rerolls} {rerolls === 1 ? 'cambio' : 'cambios'} de objetos por usar.</p>}
        {runItems.length > 0 ? <ItemList items={runItems} /> : <p>Aún no llevas objetos.</p>}
        {nextItems.length > 0 && (
          <>
            <p>Para esta ronda:</p>
            <ItemList items={nextItems} />
          </>
        )}
        {synergies.length > 0 && (
          <ul className="rules">
            {synergies.map((k) => <Rule key={k} icon="star" name={SYNERGIES[k].name}>{SYNERGIES[k].text}</Rule>)}
          </ul>
        )}
      </Fold>
    </>
  )
}

const COLORS = [['w', 'Blancas'], ['random', 'Al azar'], ['b', 'Negras']] as const

function Free({ rating, elo, setElo, clock, setClock }: ClockProps & { rating: number; elo: number; setElo: (n: number) => void }) {
  const { lang, t } = useI18n()
  const [color, setColor] = useState<(typeof COLORS)[number][0]>('random')
  const [pure, setPure] = useState(false)
  const [localPvp, setLocalPvp] = useState(false)
  const [chess960, setChess960] = useState(false)
  const tier = rivalTierForElo(elo)
  const [rivalName, setRivalName] = useState(() => randomRivalName(elo))
  useEffect(() => {
    setRivalName(randomRivalName(elo))
  }, [tier.upTo])
  const start = () => {
    const { id, minutes, increment } = TIME_CONTROLS[clock]
    const f960 = chess960 ? chess960Fen() : null
    useGame.getState().start(buildConfig({
      mode: 'free',
      rival: { name: localPvp ? (lang === 'en' ? '2 players' : '2 jugadores') : rivalName, piece: localPvp ? 'k' : tier.piece, elo, mods: [] },
      color: localPvp ? 'w' : (color === 'random' ? randomColor() : color),
      minutes,
      increment,
      timeControl: id,
      pure: localPvp ? true : pure,
      localPvp,
      customFen: f960?.fen,
      chess960,
    }))
    go('partida')
  }
  const startScenario = (sc: SaveScenario) => {
    useGame.getState().start(buildConfig({
      mode: 'free',
      rival: { name: sc.name, piece: 'r', elo: sc.elo, mods: [] },
      color: sc.color,
      customFen: sc.fen,
      pure: true,
    }))
    go('partida')
  }
  const colorLabel = (id: (typeof COLORS)[number][0]) => id === 'w' ? t('common.white') : id === 'b' ? t('common.black') : t('common.random')
  const tcLabel = timeControlLabel(lang, TIME_CONTROLS[clock].id, TIME_CONTROLS[clock].label)
  return (
    <>
      <h1 className="huge">{localPvp ? (lang === 'en' ? 'Two players' : 'Dos jugadores') : chess960 ? 'Chess960' : rivalName}</h1>
      <p>{localPvp ? (lang === 'en' ? 'On this board.' : 'En este tablero.') : `${elo} ELO`}</p>
      {!localPvp && <LevelPresets mode="free" rating={rating} value={elo} onChange={setElo} />}
      <button className="btn primary big" onClick={start}>{t('common.play')}</button>
      <Fold title={lang === 'en' ? 'Options' : 'Opciones'} now={chess960 ? `960 · ${tcLabel}` : tcLabel}>
        <ClockPicker clock={clock} setClock={setClock} />
        {!localPvp && (
          <>
            <LevelSlider mode="free" value={elo} onChange={setElo} />
            <label className="field">
              <span>{t('home.free.color')}</span>
              <select value={color} onChange={(e) => setColor(e.target.value as typeof color)}>
                {COLORS.map(([id]) => <option key={id} value={id}>{colorLabel(id)}</option>)}
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={pure} onChange={(e) => setPure(e.target.checked)} />{t('home.free.noHelp')} (+30 %)</label>
          </>
        )}
        <label className="check"><input type="checkbox" checked={chess960} onChange={(e) => setChess960(e.target.checked)} />{t('home.free.chess960')}</label>
        <label className="check"><input type="checkbox" checked={localPvp} onChange={(e) => setLocalPvp(e.target.checked)} />{t('home.free.passAndPlay')}</label>
      </Fold>
      <Fold title={t('home.free.savePos')} now={String(SAVE_SCENARIOS.length)}>
        <div className="choices">
          {SAVE_SCENARIOS.map((sc) => (
            <button key={sc.id} className="choice" onClick={() => startScenario(sc)}>
              {sc.name}
              <small>{sc.text} ({sc.elo} ELO)</small>
            </button>
          ))}
        </div>
      </Fold>
    </>
  )
}

export function HomeScreen({ panes, onTab, seed }: SectionProps<HomeTab> & { seed?: string }) {
  const { lang, t } = useI18n()
  const { run, roguelikeRun, ratings } = useProfile(
    useShallow((p) => ({ run: p.run, roguelikeRun: p.roguelikeRun, ratings: p.ratings })),
  )
  const game = useGame((s) => (s.status === 'playing' || s.status === 'mated' ? s.config : null))
  const [clock, setClock] = useState(2) // Rápida 10 por defecto
  const rating = ratings[TIME_CONTROLS[clock].id]
  const recFree = recommendedElo('free', rating)
  const [elo, setElo] = useState(recFree)
  useEffect(() => {
    setElo(recFree)
  }, [recFree])
  const active = run?.stage === 'choose' || run?.stage === 'playing'
  const homeTabs = HOME_TABS.map(([id]) => [id, t(`tab.${id}` as const)] as const)

  const content = (mode: HomeTab) => {
    // Solo puede haber una partida abierta; las otras modalidades esperan a que se cierre.
    const busy = game && game.mode !== mode ? game : mode === 'free' ? game : null
    return (
      <div className="home">
        <Tabs label={lang === 'en' ? 'Game mode' : 'Modo de juego'} tabs={homeTabs} value={mode} onChange={onTab} />
        <section className="home-text">
          {busy ? (
            <>
              <h1 className="huge">{lang === 'en' ? 'Game in progress' : 'Partida en curso'}</h1>
              <p>{busy.rival.name}</p>
              <button className="btn primary big" onClick={() => go('partida')}>{t('common.continue')}</button>
              <StartOver mode={busy.mode} />
            </>
          ) : mode === 'run' ? (
            <Climb clock={clock} setClock={setClock} />
          ) : mode === 'roguelike' ? (
            <Roguelike clock={clock} setClock={setClock} initialSeed={seed} />
          ) : (
            <Free rating={rating} elo={elo} setElo={setElo} clock={clock} setClock={setClock} />
          )}
          <BackupReminder />
        </section>
        {mode === 'run' ? (
          <Stairs position={run?.path.length ?? 0} rival={active ? run!.options[0].piece : undefined} fallen={run?.stage === 'lost'} />
        ) : (
          <Pedestal type={mode === 'roguelike' ? (roguelikeRun?.rival.piece ?? 'q') : rivalTierForElo(elo).piece} />
        )}
      </div>
    )
  }

  return <Panes panes={panes}>{content}</Panes>
}
