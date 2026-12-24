import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import type { Color, PieceSymbol } from 'chess.js'
import { Chess } from 'chess.js'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { MoveList } from '../components/MoveList.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { EvalBar, Piece, Points, Sheet } from '../components/ui.tsx'
import { BOARD_POWER_INFO } from '../lib/boardPowers.ts'
import { PERSONALITIES } from '../lib/bot.ts'
import { CALIBRATION_MIN_MOVES } from '../lib/calibration.ts'
import { formatScore, isSpecialMove, materialDiff, uciParts } from '../lib/chess.ts'
import { CLASS_INFO, gameAccuracy, type MoveClass } from '../lib/classify.ts'
import { openingName } from '../lib/openings.ts'
import { BOSS_RULES, MODS, timeControlById, UPGRADES, type ChargeId } from '../lib/rogue.ts'
import { activeSynergies, CURSES, foggedFen, formatItemId, QUALITY_INFO, rogueItemById, SYNERGIES, visibleSquares } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { hangingPieces } from '../lib/see.ts'
import { shareVictoryCard } from '../lib/shareCard.ts'
import { currentFen, effectiveElo, useClock, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

// Durante la partida solo se celebran los aciertos: saber que has fallado es algo que se desbloquea.
const PRAISED: MoveClass[] = ['brillante', 'genial', 'mejor', 'excelente', 'libro']
const POWERS: ChargeId[] = ['rewind', 'warn', 'hint', 'intent', 'oracle', 'hourglass', 'blunder', 'brilliant']
const SCOPE_LABEL = { instant: 'Uso', match: 'Partida', run: 'Run' } as const

function clockText(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const Captured = memo(function Captured({
  pieces,
  color,
  lead,
}: {
  pieces: PieceSymbol[]
  color: Color
  lead: number
}) {
  if (!pieces.length && lead <= 0) return null
  const ordered = [...pieces].reverse()
  return (
    <div className="captured-row" aria-label={lead > 0 ? `Ventaja de material +${lead}` : 'Piezas capturadas'}>
      <span className="captured-pieces">
        {ordered.map((p, i) => (
          <Piece key={`${p}-${i}`} type={p} color={color} size={18} />
        ))}
      </span>
      {lead > 0 && <b className="captured-lead">+{lead}</b>}
    </div>
  )
})

const Clock = memo(function Clock({ color }: { color: 'w' | 'b' }) {
  const ms = useClock((c) => c.clocks?.[color])
  const { visible, running } = useGame(
    useShallow((s) => ({
      visible: !!s.config?.clock && (color === s.config.color || !!s.config.clock.rival),
      running: s.status === 'playing' && !s.pendingDraft && currentFen(s).split(' ')[1] === color,
    })),
  )
  if (ms === undefined || !visible) return null
  return <span className={`clock${running ? ' running' : ''}${ms < 30_000 ? ' low' : ''}`}>{clockText(ms)}</span>
})

const Powers = memo(function Powers() {
  const s = useGame(
    useShallow((st) => ({
      configCharges: st.config!.charges,
      charges: st.charges,
      skipTurnCharges: st.skipTurnCharges,
      skipRivalNext: st.skipRivalNext,
      boardPowers: st.boardPowers,
      brilliantMove: st.brilliantMove,
      hasClock: !!st.config?.clock,
      thinking: st.thinking,
      tentative: st.tentative,
      pendingDraft: st.pendingDraft,
      hint: st.hint,
      warnOn: st.warnOn,
      status: st.status,
      hasMoves: st.moves.some((m) => !isSpecialMove(m.uci)),
      toggleWarn: st.toggleWarn,
      use: st.use,
      useSkipTurn: st.useSkipTurn,
      useBoardPower: st.useBoardPower,
    })),
  )
  const busy = s.thinking || !!s.tentative || !!s.pendingDraft
  // Lo que aún no se ha desbloqueado no se enseña: el hueco vacío es más claro que un botón apagado.
  const owned = POWERS.filter((id) => s.configCharges[id] > 0 || s.charges[id] > 0)
  const showSkip = s.skipTurnCharges > 0 || s.skipRivalNext
  return (
    <div className="powers">
      {owned.map((id) => {
        const up = UPGRADES.find((u) => u.id === id)!
        const left = s.charges[id]
        const pendingHint = id === 'hint' && s.hint && !s.hint.full
        const passive = id === 'warn'
        const isBrilliant = id === 'brilliant'
        const brilliantReady = isBrilliant && !!s.brilliantMove && left > 0 && s.status === 'playing' && !busy
        const disabled = passive
          ? left < 1
          : s.status !== 'playing' ||
            busy ||
            (left < 1 && !pendingHint) ||
            (id === 'rewind' && !s.hasMoves) ||
            (id === 'hourglass' && !s.hasClock) ||
            (isBrilliant && !s.brilliantMove)
        return (
          <button
            key={id}
            className={brilliantReady ? 'power glow' : 'power'}
            disabled={disabled}
            title={isBrilliant && !s.brilliantMove ? 'Brillará cuando haya una jugada brillante (!!) disponible.' : up.text}
            aria-pressed={passive ? s.warnOn && left > 0 : undefined}
            onClick={() => (id === 'warn' ? s.toggleWarn() : void s.use(id))}
          >
            <span className="power-disc"><Icon name={up.icon} size={26} /><b>{left}</b></span>
            {pendingHint ? '¿Adónde?' : brilliantReady ? '¡Brillante!' : up.name}
          </button>
        )
      })}
      {showSkip && (
        <button
          className={s.skipRivalNext ? 'power armed' : 'power'}
          disabled={s.status !== 'playing' || busy}
          aria-pressed={s.skipRivalNext}
          title="El rival pierde su próximo turno y juegas dos veces seguidas."
          onClick={() => s.useSkipTurn()}
        >
          <span className="power-disc"><Icon name="skip" size={26} /><b>{s.skipTurnCharges}</b></span>
          {s.skipRivalNext ? 'Listo' : 'Doble turno'}
        </button>
      )}
      {s.boardPowers.map((kind, idx) => {
        const meta = BOARD_POWER_INFO[kind]
        return (
          <button
            key={`${kind}-${idx}`}
            className="power board-power"
            disabled={s.status !== 'playing' || busy}
            title={`${meta.name}: ${meta.text}`}
            onClick={() => s.useBoardPower(idx)}
          >
            <span className="power-disc"><Icon name="star" size={26} /><b>1</b></span>
            {meta.short}
          </button>
        )
      })}
    </div>
  )
})

function RogueDraft() {
  const { pendingDraft, pickRogueOffer, rerollDraft } = useGame(
    useShallow((st) => ({
      pendingDraft: st.pendingDraft,
      pickRogueOffer: st.pickRogueOffer,
      rerollDraft: st.rerollDraft,
    })),
  )
  const roguelikeRun = useProfile((p) => p.roguelikeRun)
  if (!pendingDraft) return null
  const hasD6 = !!roguelikeRun?.runItems.includes('d6')
  const freeD6 = hasD6 && !pendingDraft.d6Used
  const rerolls = roguelikeRun?.rerolls ?? 0
  const canReroll = freeD6 || rerolls > 0
  return (
    <Sheet title="Elige un objeto">
      <p className="draft-reason">{pendingDraft.reason}</p>
      <div className="choices">
        {pendingDraft.offers.map((id) => {
          const item = rogueItemById(id)
          const q = QUALITY_INFO[item.quality]
          return (
            <button key={id} className="choice with-icon draft-card" onClick={() => pickRogueOffer(id)}>
              <span className="token sprite-token" style={{ borderColor: q.color }}>
                <ItemSprite sprite={item.sprite} size={36} />
              </span>
              <span className="draft-body">
                <span className="draft-meta">
                  <span className="id-tag">{formatItemId(item.numId)}</span>
                  <span className="q-badge" style={{ background: q.color }}>{q.tag}</span>
                  <span className="scope-tag">{SCOPE_LABEL[item.scope]}</span>
                </span>
                <strong>{item.name}</strong>
                <small>{item.text}</small>
              </span>
            </button>
          )
        })}
      </div>
      {(hasD6 || rerolls > 0) && (
        <button className="btn reroll-btn" disabled={!canReroll} onClick={rerollDraft}>
          <ItemSprite sprite="die" size={20} />
          {freeD6 ? 'Reroll gratis (D6)' : rerolls > 0 ? `Reroll (${rerolls})` : 'D6 usado en este draft'}
        </button>
      )}
    </Sheet>
  )
}

function Result() {
  const s = useGame(
    useShallow((st) => ({
      config: st.config!,
      moves: st.moves,
      outcome: st.outcome,
      reason: st.reason,
      reward: st.reward,
      ratingChange: st.ratingChange,
      calibratedElo: st.calibratedElo,
      calibrationFromOnboarding: st.calibrationFromOnboarding,
      close: st.close,
    })),
  )
  const { run, roguelikeRun } = useProfile(useShallow((p) => ({ run: p.run, roguelikeRun: p.roguelikeRun })))
  const [sharedMsg, setSharedMsg] = useState('')
  const config = s.config
  const isCalibration = config.mode === 'calibration'
  const lives = config.mode === 'run' ? run?.lives : config.mode === 'roguelike' ? roguelikeRun?.lives : undefined
  const tcLabel = timeControlById(config.timeControl).label
  const title = isCalibration
    ? (s.calibrationFromOnboarding ? 'ELO calibrado' : `ELO calibrado (${tcLabel})`)
    : config.localPvp
      ? (s.outcome === 'draw' ? 'Tablas' : s.outcome === 'win' ? 'Ganan blancas' : 'Ganan negras')
      : s.outcome === 'win' ? 'Victoria' : s.outcome === 'draw' ? 'Tablas' : 'Derrota'
  const mineMoves = s.moves.filter((m) => !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color)
  const losses = mineMoves.filter((m) => m.loss !== undefined && m.cls !== 'libro' && m.cls !== 'forzada').map((m) => m.loss!)
  const acc = gameAccuracy(losses)
  const brilliantCount = mineMoves.filter((m) => m.cls === 'brillante' || m.cls === 'genial').length
  const blunderCount = mineMoves.filter((m) => m.cls === 'grave' || m.cls === 'error').length
  const doShare = async () => {
    try {
      const modeLabel = config.mode === 'roguelike' ? `Roguelike · R${config.roundNumber ?? 1}` : config.mode === 'run' ? 'Escalada' : tcLabel
      const res = await shareVictoryCard({
        title,
        subtitle: config.localPvp ? `Partida local · ${s.reason}` : `Contra ${config.rival.name} (${config.rival.elo} ELO)`,
        stats: [
          { label: 'Modo', value: modeLabel },
          { label: 'Precisión', value: acc !== null ? `${Math.round(acc)}%` : '—' },
          { label: 'Jugadas', value: String(mineMoves.length) },
        ],
        footer: config.mode === 'roguelike' && roguelikeRun?.runItems.length
          ? `Build: ${roguelikeRun.runItems.slice(0, 4).map((id) => rogueItemById(id).name).join(' · ')}`
          : s.ratingChange !== 0
            ? `ELO ${tcLabel}: ${s.ratingChange > 0 ? `+${s.ratingChange}` : s.ratingChange}`
            : undefined,
      })
      setSharedMsg(res === 'shared' ? 'Compartido.' : 'Imagen guardada.')
    } catch {
      setSharedMsg('')
    }
  }
  const leave = (action: () => void) => () => {
    action()
    s.close()
  }
  if (isCalibration) {
    return (
      <Sheet title={title}>
        <p>{s.reason === 'calibración completada' ? 'Ajustado según tus jugadas.' : `Por ${s.reason}.`}</p>
        {!s.reward || s.calibratedElo === null ? <p>Calculando tu ELO…</p> : (
          <>
            <p className="calibration-elo"><strong>{s.calibratedElo}</strong> <span>ELO</span></p>
            <p className="elo-note">
              {s.ratingChange !== 0
                ? `${s.ratingChange > 0 ? `+${s.ratingChange}` : s.ratingChange} respecto a ${config.rival.elo} ELO`
                : `Mantiene ${config.rival.elo} ELO`}
            </p>
            <button className="btn primary big" onClick={leave(() => go(s.calibrationFromOnboarding ? 'jugar' : 'perfil'))}>Continuar</button>
            <button className="btn big" onClick={leave(() => go('analisis', config.id))}>Analizar</button>
          </>
        )}
      </Sheet>
    )
  }
  return (
    <Sheet title={title}>
      <p>
        Por {s.reason}.
        {s.outcome === 'loss' && lives !== undefined && lives > 0 && ` ${lives} ${lives === 1 ? 'vida' : 'vidas'}.`}
      </p>
      {config.mode === 'roguelike' ? (
        <p className="elo-note">Sin ELO</p>
      ) : s.ratingChange !== 0 ? (
        <p className="elo-note">ELO {tcLabel} {s.ratingChange > 0 ? `+${s.ratingChange}` : s.ratingChange}</p>
      ) : null}
      {!s.reward ? <p>Contando…</p> : (
        <>
          {!config.localPvp && acc !== null && (
            <dl className="result-summary" aria-label="Resumen rápido">
              <div><dt>Precisión</dt><dd>{Math.round(acc)}%</dd></div>
              <div><dt>Brillantes</dt><dd>{brilliantCount}</dd></div>
              <div><dt>Errores</dt><dd>{blunderCount}</dd></div>
            </dl>
          )}
          {config.mode !== 'roguelike' && !config.localPvp ? (
            <Points value={s.reward.total} big />
          ) : s.outcome === 'win' && roguelikeRun ? (
            <p className="gold-tag">Oro de run: <strong>{roguelikeRun.gold}</strong></p>
          ) : null}
          <button className="btn primary big" onClick={leave(() => go(config.endgameId ? 'jugadas' : 'jugar', config.endgameId ? undefined : config.mode))}>Continuar</button>
          <div className="row">
            <button className="btn" onClick={leave(() => go('analisis', config.id))}>Analizar</button>
            <button className="btn" onClick={() => void doShare()}>{sharedMsg || 'Compartir'}</button>
          </div>
          {config.mode !== 'roguelike' && !config.localPvp && (
            <details className="options">
              <summary>Desglose</summary>
              <dl className="tally">
                <div><dt>Resultado</dt><dd>{s.reward.result}</dd></div>
                <div><dt>Jugadas</dt><dd>{s.reward.moves}</dd></div>
                {s.reward.factors.map((f) => (
                  <div key={f.label}><dt>{f.label}</dt><dd>×{f.value.toLocaleString('es-ES', { maximumFractionDigits: 2 })}</dd></div>
                ))}
              </dl>
            </details>
          )}
        </>
      )}
    </Sheet>
  )
}

export function GameScreen() {
  const s = useGame(
    useShallow((st) => ({
      config: st.config,
      moves: st.moves,
      status: st.status,
      thinking: st.thinking,
      tentative: st.tentative,
      warning: st.warning,
      hint: st.hint,
      intent: st.intent,
      whiteWin: st.whiteWin,
      whiteScore: st.whiteScore,
      error: st.error,
      notice: st.notice,
      eloDelta: st.eloDelta,
      tempEloDebuff: st.tempEloDebuff,
      forceBlunderLeft: st.forceBlunderLeft,
      matchFlags: st.matchFlags,
      matchItems: st.matchItems,
      pendingDraft: st.pendingDraft,
      calibrationFromOnboarding: st.calibrationFromOnboarding,
    })),
  )
  const { onboarded, upgrades, equipped, run, roguelikeRun } = useProfile(
    useShallow((p) => ({ onboarded: p.onboarded, upgrades: p.upgrades, equipped: p.equipped, run: p.run, roguelikeRun: p.roguelikeRun })),
  )
  const [menu, setMenu] = useState(false)
  const menuArea = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuArea.current?.contains(e.target as Node)) setMenu(false)
    }
    // En captura: el tablero detiene la propagación de sus propios toques.
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', close)
    }
  }, [menu])
  const { config } = s
  const fen = currentFen(s)
  const isRoguelike = config?.mode === 'roguelike'
  const isCalibration = config?.mode === 'calibration'
  const silenced = !!config && (isCalibration || config.pureBonus || config.rival.mods.includes('silence'))
  const xray = isCalibration
    ? false
    : isRoguelike
      ? !!s.matchFlags.xray
      : upgrades.xray > 0 && equipped.includes('xray') && !!config && !silenced

  const shownFen = useMemo(() => {
    if (!s.tentative) return fen
    const chess = new Chess(fen)
    chess.move(uciParts(s.tentative))
    return chess.fen()
  }, [fen, s.tentative])

  const fogActive = isRoguelike && config?.curse === 'fog'
  const visSet = useMemo(() => (fogActive && config ? visibleSquares(shownFen, config.color) : undefined), [fogActive, shownFen, config])
  const displayFen = useMemo(() => (fogActive && config ? foggedFen(shownFen, config.color) : undefined), [fogActive, shownFen, config])

  const hanging = useMemo(
    () => (xray && !fogActive ? [...hangingPieces(shownFen, 'w').map((h) => ({ ...h, color: 'w' })), ...hangingPieces(shownFen, 'b').map((h) => ({ ...h, color: 'b' }))] : []),
    [shownFen, xray, fogActive],
  )
  const { taken, diff } = useMemo(() => materialDiff(fen), [fen])
  const shapes = useMemo<DrawShape[]>(() => {
    if (!config) return []
    const out: DrawShape[] = hanging.map((h) => ({ orig: h.square as Key, brush: h.color === config.color ? 'red' : 'green' }))
    if (s.hint) {
      const { from, to } = uciParts(s.hint.uci)
      out.push({ orig: from, dest: s.hint.full ? to : undefined, brush: 'blue' })
    }
    if (s.intent) {
      const { from, to } = uciParts(s.intent)
      out.push({ orig: from, dest: to, brush: 'yellow' })
    }
    return out
  }, [hanging, config, s.hint, s.intent])

  const handleMove = useCallback((uci: string) => {
    void useGame.getState().playerMove(uci)
  }, [])

  if (!config) {
    return (
      <div className="empty">
        <p>No hay ninguna partida en marcha.</p>
        <button className="btn primary big" onClick={() => go('jugar')}>Jugar</button>
      </div>
    )
  }

  const turn = fen.split(' ')[1] as 'w' | 'b'
  const myTurn = config.localPvp ? true : turn === config.color
  const canMove = s.status === 'playing' && myTurn && !s.thinking && !s.tentative && !s.pendingDraft
  const premoveColor = !config.localPvp && !isCalibration && s.status === 'playing' && !s.pendingDraft && !s.tentative
    ? config.color
    : undefined

  const mineIndex = s.moves.findLastIndex((m) => !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color)
  const mine = s.moves[mineIndex]
  const playerMovesCount = s.moves.filter((m) => !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color).length
  const canFinishCalibration = playerMovesCount >= CALIBRATION_MIN_MOVES
  const praised = !s.tentative && mine?.cls && PRAISED.includes(mine.cls) ? mine : null
  const showEval = isCalibration
    ? false
    : isRoguelike
      ? !!s.matchFlags.evalbar
      : !silenced && (upgrades.evalbar > 0 || (config.mode === 'run' && run?.relics.includes('crystal')))
  const skipCalibration = () => {
    if (!onboarded) {
      useProfile.getState().onboard(config.rival.elo)
      useGame.getState().close()
      go('jugar')
    } else {
      useGame.getState().close()
      go('perfil')
    }
  }
  const lead = config.color === 'w' ? diff : -diff
  const rivalColor = config.color === 'w' ? 'b' : 'w'
  const badge = praised ? { square: uciParts(praised.uci).to, cls: praised.cls! } : undefined
  const lastNormalMove = s.tentative ?? [...s.moves].reverse().find((m) => !isSpecialMove(m.uci))?.uci
  const liveElo = effectiveElo(config.rival.elo, s.eloDelta, s.tempEloDebuff)
  const runItems = isRoguelike ? (roguelikeRun?.runItems ?? []) : []
  const synergies = isRoguelike ? activeSynergies(runItems) : []
  const curseInfo = config.curse ? CURSES[config.curse] : null
  const bossRuleInfo = config.rival.bossRule ? BOSS_RULES[config.rival.bossRule] : null
  const personalityInfo = config.rival.personality ? PERSONALITIES[config.rival.personality] : null

  return (
    <div className="game">
      <header className="game-top" ref={menuArea}>
        {s.status !== 'playing' && s.status !== 'mated' && (
          <button
            className="round"
            aria-label="Volver"
            onClick={() => go(isCalibration ? (s.calibrationFromOnboarding ? 'jugar' : 'perfil') : 'jugar', isCalibration ? undefined : config.mode)}
          >
            <Icon name="left" />
          </button>
        )}
        <p className={s.thinking ? 'rival-name thinking' : 'rival-name'}>
          <Piece type={config.rival.piece} color={rivalColor} size={40} />
          <strong>{config.localPvp ? 'Negras' : config.rival.name}</strong>
          {!config.localPvp && (
            <span>
              {liveElo !== config.rival.elo ? (
                <><s className="elo-old">{config.rival.elo}</s> {liveElo}</>
              ) : config.rival.elo}
            </span>
          )}
        </p>
        <Clock color={rivalColor} />
        <button className="round" aria-label="Más" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" /></button>
        {menu && (
          <div className="menu">
            {config.rival.mods.map((m) => <p key={m}><strong>{MODS[m].name}.</strong> {MODS[m].text}</p>)}
            {isRoguelike && (
              <div className="menu-effects">
                <p><strong>{config.isBoss ? `Jefe · Ronda ${config.roundNumber ?? 1}` : `Ronda ${config.roundNumber ?? 1}`}</strong> · {liveElo} ELO</p>
                {personalityInfo && <p>Estilo: <strong>{personalityInfo.name}</strong>.</p>}
                {curseInfo && <p>Maldición: <strong>{curseInfo.name}</strong> — {curseInfo.text}</p>}
                {synergies.length > 0 && (
                  <p>Sinergias: {synergies.map((k) => SYNERGIES[k].name).join(', ')}.</p>
                )}
                {s.tempEloDebuff && <p>−{s.tempEloDebuff.amount} ELO ({s.tempEloDebuff.movesLeft} jug.)</p>}
                {s.forceBlunderLeft > 0 && <p>Despiste ({s.forceBlunderLeft})</p>}
                {(runItems.length > 0 || s.matchItems.length > 0) && (
                  <ul className="effect-list">
                    {runItems.map((id, i) => {
                      const item = rogueItemById(id)
                      return <li key={`r-${i}`}><ItemSprite sprite={item.sprite} size={18} /> <strong>{item.name}</strong> (Run)</li>
                    })}
                    {s.matchItems.filter((id) => rogueItemById(id).scope !== 'run').map((id, i) => {
                      const item = rogueItemById(id)
                      return <li key={`m-${i}`}><ItemSprite sprite={item.sprite} size={18} /> <strong>{item.name}</strong></li>
                    })}
                  </ul>
                )}
              </div>
            )}
            {isCalibration && (
              <p><strong>Calibración</strong> · ELO en vivo: {liveElo} ({playerMovesCount}/{CALIBRATION_MIN_MOVES} jug.)</p>
            )}
            <p>{openingName(s.moves.map((m) => m.after)) ?? 'Sin apertura'}</p>
            <MoveList sans={s.moves.map((m) => m.san)} current={s.moves.length - 1} />
            {s.status === 'playing' && <button className="btn danger" onClick={() => { setMenu(false); useGame.getState().resign() }}>Abandonar</button>}
          </div>
        )}
      </header>

      {bossRuleInfo && <p className="curse-strip"><strong>{bossRuleInfo.name}:</strong> {bossRuleInfo.text}</p>}
      {curseInfo && <p className="curse-strip"><strong>{curseInfo.name}:</strong> {curseInfo.text}</p>}
      <Captured pieces={taken[rivalColor]} color={config.color} lead={lead < 0 ? -lead : 0} />
      {showEval && <EvalBar white={s.whiteWin} label={formatScore(s.whiteScore)} flipped={config.color === 'b'} />}
      <Board
        fen={shownFen}
        displayFen={displayFen}
        visibleSquares={visSet}
        orientation={config.color}
        lastMove={lastNormalMove}
        onMove={canMove ? handleMove : undefined}
        premoveColor={premoveColor}
        shapes={shapes}
        badge={badge}
      />

      <footer className="game-bottom">
        <Captured pieces={taken[config.color]} color={rivalColor} lead={lead > 0 ? lead : 0} />
        {s.error && <p role="alert">{s.error}</p>}
        {s.warning ? (
          <div className="ask" role="alert">
            <p><strong>{s.warning.loss >= 20 ? 'Eso es un error grave.' : 'Eso es un error.'}</strong> ¿Seguro?</p>
            <button className="btn primary" autoFocus onClick={() => useGame.getState().confirmWarning(false)}>Cambiar</button>
            <button className="btn" onClick={() => useGame.getState().confirmWarning(true)}>Jugarla</button>
          </div>
        ) : s.status === 'mated' ? (
          <div className="ask" role="alert">
            <p><strong>Jaque mate.</strong> Aún puedes volver atrás.</p>
            <button className="btn primary" onClick={() => void useGame.getState().use('rewind')}>Rebobinar</button>
            <button className="btn" onClick={() => useGame.getState().acceptMate()}>Aceptar</button>
          </div>
        ) : (
          <>
            <div className="status">
              <p key={praised ? `${mineIndex}-${praised.cls}` : s.notice ?? 'none'} className="praise" aria-live="polite">
                {s.notice ? s.notice : (
                  <>
                    {praised && <><i style={{ background: CLASS_INFO[praised.cls!].color }} />{CLASS_INFO[praised.cls!].label}{praised.points > 0 && ` +${praised.points}`}</>}
                    {!praised && canMove && (config.localPvp ? (turn === 'w' ? 'Juegan blancas' : 'Juegan negras') : 'Te toca')}
                  </>
                )}
              </p>
              <Clock color={config.color} />
            </div>
            {isCalibration ? (
              <div className="calibration-bar">
                <button
                  className="btn primary"
                  disabled={!canFinishCalibration || s.thinking || s.status !== 'playing'}
                  onClick={() => useGame.getState().finishCalibration()}
                >
                  {canFinishCalibration
                    ? `Aplicar ${liveElo} ELO`
                    : `Juega ${CALIBRATION_MIN_MOVES - playerMovesCount} ${CALIBRATION_MIN_MOVES - playerMovesCount === 1 ? 'jugada' : 'jugadas'} más`}
                </button>
                <button className="link" onClick={skipCalibration}>
                  {onboarded ? 'Cancelar' : `Saltar (${config.rival.elo} ELO)`}
                </button>
              </div>
            ) : <Powers />}
          </>
        )}
      </footer>
      {s.pendingDraft && <RogueDraft />}
      {s.status === 'over' && <Result />}
    </div>
  )
}
