import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import type { Color, PieceSymbol, Square } from 'chess.js'
import { Chess } from 'chess.js'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { MoveList } from '../components/MoveList.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { ItemChoice, ItemList } from '../components/RogueItem.tsx'
import { EvalBar, Fold, Piece, Points, Sheet } from '../components/ui.tsx'
import { BOARD_POWER_INFO, boardPowerTargets, type BoardPowerKind, type PieceStatus } from '../lib/boardPowers.ts'
import { PERSONALITIES } from '../lib/bot.ts'
import { CALIBRATION_MIN_MOVES } from '../lib/calibration.ts'
import { formatScore, isSpecialMove, materialDiff, uciParts } from '../lib/chess.ts'
import { CLASS_INFO, gameAccuracy } from '../lib/classify.ts'
import { openingName } from '../lib/openings.ts'
import { atPace, BOSS_RULES, MODS, UPGRADES, type ChargeId } from '../lib/rogue.ts'
import { activeSynergies, CURSES, foggedFen, rogueItemById, SYNERGIES, visibleSquares } from '../lib/roguelike.ts'
import { go, goToArrival } from '../lib/router.ts'
import { classLabel, upgradeLabel } from '../lib/i18n.ts'
import { hangingPieces } from '../lib/see.ts'
import { shareCard } from '../lib/shareCard.ts'
import { copyLink, seedUrl, SITE_URL } from '../lib/shareLink.ts'
import { useI18n } from '../lib/useI18n.ts'
import { currentFen, effectiveElo, showsVerdict, useClock, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

const STATUS_LOOK = {
  frozen: { tint: '#7fc4f0', badge: '#2a6fa8' },
  shielded: { tint: '#ffc857', badge: '#8a5a00' },
} as const

/** Casilla teñida y turnos que le quedan, en la esquina que no usa la valoración de la jugada. */
function statusShape({ square, kind, turns }: PieceStatus): DrawShape {
  const { tint, badge } = STATUS_LOOK[kind]
  return {
    orig: square as Key,
    customSvg: {
      center: 'orig',
      html: `<g><rect x="3" y="3" width="94" height="94" rx="12" fill="${tint}" fill-opacity="0.38" stroke="${badge}" stroke-width="6"/><circle cx="17" cy="17" r="17" fill="${badge}"/><text x="17" y="26" text-anchor="middle" font-size="26" font-weight="800" fill="#fff" font-family="Gabarito Variable, sans-serif">${turns}</text></g>`,
    },
  }
}

const POWERS: ChargeId[] = ['rewind', 'warn', 'hint', 'intent', 'oracle', 'hourglass', 'blunder', 'brilliant']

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
  return (
    <span className="captured" role="img" aria-label={lead > 0 ? `Ventaja de material +${lead}` : 'Piezas capturadas'}>
      {[...pieces].reverse().map((p, i) => <Piece key={`${p}-${i}`} type={p} color={color} size={18} />)}
      {lead > 0 && <b>+{lead}</b>}
    </span>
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

const Powers = memo(function Powers({ onBoardPower }: { onBoardPower: (index: number) => void }) {
  const { lang, t } = useI18n()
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
        const label = upgradeLabel(lang, id, up.name, up.text)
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
            title={label.text}
            aria-pressed={passive ? s.warnOn && left > 0 : undefined}
            onClick={() => (id === 'warn' ? s.toggleWarn() : void s.use(id))}
          >
            <span className="power-disc"><Icon name={up.icon} size={26} /><b>{left}</b></span>
            {pendingHint ? t('game.where') : brilliantReady ? t('game.brilliant') : label.name}
          </button>
        )
      })}
      {showSkip && (
        <button
          className={s.skipRivalNext ? 'power armed' : 'power'}
          disabled={s.status !== 'playing' || busy}
          aria-pressed={s.skipRivalNext}
          onClick={() => s.useSkipTurn()}
        >
          <span className="power-disc"><Icon name="skip" size={26} /><b>{s.skipTurnCharges}</b></span>
          {s.skipRivalNext ? t('game.ready') : t('game.doubleTurn')}
        </button>
      )}
      {[...new Set(s.boardPowers)].map((kind) => {
        const meta = BOARD_POWER_INFO[kind]
        return (
          <button
            key={kind}
            className="power"
            disabled={s.status !== 'playing' || busy}
            title={`${meta.name}: ${meta.text}`}
            onClick={() => onBoardPower(s.boardPowers.indexOf(kind))}
          >
            <span className="power-disc">
              <ItemSprite sprite={meta.sprite} size={48} />
              <b>{s.boardPowers.filter((k) => k === kind).length}</b>
            </span>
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
  const freeD6 = !!roguelikeRun?.runItems.includes('d6') && !pendingDraft.d6Used
  const rerolls = roguelikeRun?.rerolls ?? 0
  const canReroll = freeD6 || rerolls > 0
  return (
    <Sheet title="Elige un objeto">
      <p>{pendingDraft.reason}.</p>
      <div className="choices">
        {pendingDraft.offers.map((id) => <ItemChoice key={id} id={id} onClick={() => pickRogueOffer(id)} />)}
      </div>
      {canReroll && (
        <button className="btn" onClick={rerollDraft}>{freeD6 ? 'Cambiar objetos gratis' : `Cambiar objetos (${rerolls})`}</button>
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
  const scored = config.mode !== 'roguelike' && !config.localPvp
  const lives = config.mode === 'run' ? run?.lives : config.mode === 'roguelike' ? roguelikeRun?.lives : undefined
  const title = isCalibration
    ? 'Este es tu nivel'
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
      const last = s.moves.findLast((m) => !isSpecialMove(m.uci))
      const css = getComputedStyle(document.documentElement)
      const rival = `${config.rival.name}, ${config.rival.elo} ELO`
      const stats = [{ value: String(mineMoves.length), label: mineMoves.length === 1 ? 'jugada' : 'jugadas' }]
      if (acc !== null && !config.localPvp) stats.unshift({ value: `${Math.round(acc)} %`, label: 'precisión' })
      const link = config.mode === 'roguelike' && roguelikeRun?.seed ? seedUrl(roguelikeRun.seed) : SITE_URL
      // Se copia siempre: muchas aplicaciones descartan el texto cuando reciben una imagen.
      const copied = await copyLink(link)
      const res = await shareCard({
        tone: config.localPvp && s.outcome !== 'draw' ? 'win' : s.outcome!,
        title,
        subtitle: config.localPvp
          ? `Por ${s.reason}, en una partida local`
          : s.reason === 'jaque mate' ? `Jaque mate ${s.outcome === 'win' ? 'a' : 'de'} ${rival}` : `Por ${s.reason} contra ${rival}`,
        fen: currentFen(s),
        orientation: config.localPvp ? 'w' : config.color,
        lastMove: last && uciParts(last.uci),
        stats,
        pieceSet: useProfile.getState().pieceSet,
        board: { light: css.getPropertyValue('--board-light'), dark: css.getPropertyValue('--board-dark') },
        run: config.mode === 'roguelike'
          ? { round: config.roundNumber ?? 1, sprites: (roguelikeRun?.runItems ?? []).map((id) => rogueItemById(id).sprite) }
          : undefined,
        link,
      })
      setSharedMsg(res === 'shared' ? 'Compartido.' : copied ? 'Imagen guardada y enlace copiado.' : 'Imagen guardada.')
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
        {!s.reward || s.calibratedElo === null ? <p>Calculando tu ELO…</p> : (
          <>
            <p className="calibration-elo"><strong>{s.calibratedElo}</strong> ELO{!s.calibrationFromOnboarding && ` ${atPace(config.timeControl)}`}</p>
            <p>
              {s.ratingChange !== 0
                ? `${s.ratingChange > 0 ? `+${s.ratingChange}` : s.ratingChange} respecto a los ${config.rival.elo} de partida.`
                : 'Igual que al empezar.'}
            </p>
            <button className="btn primary big" onClick={leave(() => (s.calibrationFromOnboarding ? goToArrival() : go('perfil')))}>Continuar</button>
            <button className="btn" onClick={leave(() => go('analisis', config.id))}>Analizar</button>
          </>
        )}
      </Sheet>
    )
  }
  return (
    <Sheet title={title}>
      <p>
        Por {s.reason}.
        {config.mode !== 'roguelike' && s.ratingChange !== 0 && ` ${s.ratingChange > 0 ? '+' : ''}${s.ratingChange} ELO ${atPace(config.timeControl)}.`}
        {s.outcome === 'loss' && lives !== undefined && lives > 0 && ` Te ${lives === 1 ? 'queda 1 vida' : `quedan ${lives} vidas`}.`}
      </p>
      {!s.reward ? <p>Contando…</p> : (
        <>
          {scored ? (
            <Points value={s.reward.total} big />
          ) : config.mode === 'roguelike' && s.outcome === 'win' && roguelikeRun ? (
            <p><strong className="gold">{roguelikeRun.gold} oro</strong> para la hoguera</p>
          ) : null}
          <button className="btn primary big" onClick={leave(() => go(config.endgameId ? 'jugadas' : 'jugar', config.endgameId ? encodeURIComponent(`final:${config.endgameId}`) : config.mode))}>Continuar</button>
          <div className="row">
            <button className="btn" onClick={leave(() => go('analisis', config.id))}>Analizar</button>
            <button className="btn" onClick={() => void doShare()}>{sharedMsg || 'Compartir'}</button>
          </div>
          {!config.localPvp && (
            <Fold title="Detalles">
              <dl className="tally">
                {acc !== null && <div><dt>Precisión</dt><dd>{Math.round(acc)} %</dd></div>}
                <div><dt>Jugadas brillantes o geniales</dt><dd>{brilliantCount}</dd></div>
                <div><dt>Errores</dt><dd>{blunderCount}</dd></div>
                {scored && (
                  <>
                    <div><dt>Fichas por el resultado</dt><dd>{s.reward.result}</dd></div>
                    <div><dt>Fichas por tus jugadas</dt><dd>{s.reward.moves}</dd></div>
                    {s.reward.factors.map((f) => (
                      <div key={f.label}><dt>{f.label}</dt><dd>×{f.value.toLocaleString('es-ES', { maximumFractionDigits: 2 })}</dd></div>
                    ))}
                  </>
                )}
              </dl>
            </Fold>
          )}
        </>
      )}
    </Sheet>
  )
}

export function GameScreen() {
  const { lang } = useI18n()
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
      statuses: st.statuses,
      matchItems: st.matchItems,
      pendingDraft: st.pendingDraft,
      calibrationFromOnboarding: st.calibrationFromOnboarding,
    })),
  )
  const { onboarded, upgrades, equipped, run, roguelikeRun, confirmMove } = useProfile(
    useShallow((p) => ({
      onboarded: p.onboarded,
      upgrades: p.upgrades,
      equipped: p.equipped,
      run: p.run,
      roguelikeRun: p.roguelikeRun,
      confirmMove: !!p.settings.confirmMove,
    })),
  )
  const [menu, setMenu] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState<string | null>(null)
  const [targetingPower, setTargetingPower] = useState<{ index: number; kind: BoardPowerKind; squares: Square[]; prompt: string } | null>(null)
  const [boardFx, setBoardFx] = useState<'brilliant' | 'power' | null>(null)
  const menuArea = useRef<HTMLElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      const key = e.key.toLowerCase()
      if (key === 'f') {
        e.preventDefault()
        setFlipped((v) => !v)
        return
      }
      const st = useGame.getState()
      const busy = st.thinking || !!st.tentative || !!st.pendingDraft
      if (busy) return
      if (key === 'z' && (st.status === 'playing' || st.status === 'mated') && st.charges.rewind > 0 && st.moves.some((m) => !isSpecialMove(m.uci))) {
        e.preventDefault()
        void st.use('rewind')
      } else if (key === 'h' && st.status === 'playing' && (st.charges.hint > 0 || (st.hint && !st.hint.full))) {
        e.preventDefault()
        void st.use('hint')
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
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

  const previewMove = s.tentative ?? pendingConfirm
  const shownFen = useMemo(() => {
    if (!previewMove) return fen
    const chess = new Chess(fen)
    try {
      chess.move(uciParts(previewMove))
      return chess.fen()
    } catch {
      return fen
    }
  }, [fen, previewMove])

  const fogActive = isRoguelike && config?.curse === 'fog'
  const visSet = useMemo(() => (fogActive && config ? visibleSquares(shownFen, config.color) : undefined), [fogActive, shownFen, config])
  const displayFen = useMemo(() => (fogActive && config ? foggedFen(shownFen, config.color) : undefined), [fogActive, shownFen, config])

  const hanging = useMemo(
    () => (xray && !fogActive ? [...hangingPieces(shownFen, 'w').map((h) => ({ ...h, color: 'w' })), ...hangingPieces(shownFen, 'b').map((h) => ({ ...h, color: 'b' }))] : []),
    [shownFen, xray, fogActive],
  )
  const { taken, diff } = useMemo(() => materialDiff(fen, config?.startFen), [fen, config?.startFen])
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
    for (const st of s.statuses) {
      // Con Niebla, la marca delataría dónde está una pieza que no se ve.
      if (!visSet || visSet.has(st.square)) out.push(statusShape(st))
    }
    return out
  }, [hanging, config, s.hint, s.intent, s.statuses, visSet])

  const handleMove = useCallback((uci: string) => {
    if (confirmMove) {
      setPendingConfirm(uci)
      return
    }
    void useGame.getState().playerMove(uci)
  }, [confirmMove])

  const triggerFx = useCallback((kind: 'brilliant' | 'power') => {
    setBoardFx(kind)
    setTimeout(() => setBoardFx((cur) => (cur === kind ? null : cur)), 700)
  }, [])

  const handleBoardPower = useCallback((index: number) => {
    const st = useGame.getState()
    const cfg = st.config
    if (!cfg) return
    const kind = st.boardPowers[index]
    if (!kind) return
    const res = boardPowerTargets(currentFen(st), cfg.color, kind, cfg.startFen)
    if ('error' in res) {
      useGame.setState({ notice: res.error })
      return
    }
    if (res.squares.length === 1) {
      st.useBoardPower(index, res.squares[0])
      triggerFx('power')
      return
    }
    setPendingConfirm(null)
    setTargetingPower({ index, kind, squares: res.squares, prompt: res.prompt })
  }, [triggerFx])

  const handleSelectTarget = useCallback((sq: Square) => {
    if (!targetingPower) return
    useGame.getState().useBoardPower(targetingPower.index, sq)
    setTargetingPower(null)
    triggerFx('power')
  }, [targetingPower, triggerFx])

  // Si cambia la posición, limpiamos selección de objetivo o confirmación pendiente.
  useEffect(() => {
    setTargetingPower(null)
    setPendingConfirm(null)
  }, [fen])

  const lastMine = s.moves.findLast((m) => config && !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color)
  const verdictOn = !!config && showsVerdict(config, upgrades)
  useEffect(() => {
    if (verdictOn && lastMine?.cls === 'brillante') triggerFx('brilliant')
  }, [verdictOn, lastMine?.uci, lastMine?.cls, triggerFx])

  // Mantener pantalla encendida (Wake Lock) durante partidas con reloj activo.
  useEffect(() => {
    if (!config?.clock || s.status !== 'playing' || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let active = true
    void navigator.wakeLock.request('screen').then((l) => {
      if (active) lock = l
      else void l.release()
    }).catch(() => {})
    return () => {
      active = false
      void lock?.release().catch(() => {})
    }
  }, [config?.clock, s.status])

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
  const canMove = s.status === 'playing' && myTurn && !s.thinking && !s.tentative && !s.pendingDraft && !pendingConfirm && !targetingPower
  const premoveColor = !config.localPvp && !isCalibration && !confirmMove && !targetingPower && s.status === 'playing' && !s.pendingDraft && !s.tentative
    ? config.color
    : undefined

  const mineIndex = s.moves.findLastIndex((m) => !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color)
  const mine = s.moves[mineIndex]
  const playerMovesCount = s.moves.filter((m) => !isSpecialMove(m.uci) && m.before.split(' ')[1] === config.color).length
  const canFinishCalibration = playerMovesCount >= CALIBRATION_MIN_MOVES
  const rated = verdictOn && !s.tentative && mine?.cls ? mine : null
  const showEval = isCalibration
    ? false
    : isRoguelike
      ? !!s.matchFlags.evalbar
      : !silenced && (upgrades.evalbar > 0 || (config.mode === 'run' && run?.relics.includes('crystal')))
  const skipCalibration = () => {
    if (!onboarded) {
      useProfile.getState().onboard(config.rival.elo)
      useGame.getState().close()
      goToArrival()
    } else {
      useGame.getState().close()
      go('perfil')
    }
  }
  const lead = config.color === 'w' ? diff : -diff
  const rivalColor = config.color === 'w' ? 'b' : 'w'
  const badge = rated ? { square: uciParts(rated.uci).to, cls: rated.cls! } : undefined
  const lastNormalMove = previewMove ?? [...s.moves].reverse().find((m) => !isSpecialMove(m.uci))?.uci
  const liveElo = effectiveElo(config.rival.elo, s.eloDelta, s.tempEloDebuff)
  const runItems = isRoguelike ? (roguelikeRun?.runItems ?? []) : []
  const items = isRoguelike ? [...runItems, ...s.matchItems.filter((id) => rogueItemById(id).scope !== 'run')] : []
  const synergies = isRoguelike ? activeSynergies(runItems) : []
  const curseInfo = config.curse ? CURSES[config.curse] : null
  const bossRuleInfo = config.rival.bossRule ? BOSS_RULES[config.rival.bossRule] : null
  const personalityInfo = config.rival.personality ? PERSONALITIES[config.rival.personality] : null
  // En la partida basta el nombre de cada condición; la explicación está a un toque, en el menú.
  const rules = [...config.rival.mods.filter((m) => m !== 'boss').map((m) => MODS[m]), bossRuleInfo, curseInfo]
    .filter((x) => !!x)
    .filter((x, i, list) => list.findIndex((y) => y.name === x.name) === i)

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
          <span>
            <strong>{config.localPvp ? 'Negras' : config.rival.name}</strong>
            <span className="under">
              {!config.localPvp && (liveElo !== config.rival.elo ? <><s>{config.rival.elo}</s> {liveElo}</> : config.rival.elo)}
              <Captured pieces={taken[rivalColor]} color={config.color} lead={lead < 0 ? -lead : 0} />
            </span>
          </span>
        </p>
        <Clock color={rivalColor} />
        <button className="round" aria-label="Menú" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" /></button>
        {rules.length > 0 && (
          <button className="effects" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Icon name="alert" size={18} />{rules.map((x) => x.name).join(', ')}
          </button>
        )}
        {menu && (
          <div className="menu">
            {rules.map((x) => <p key={x.name}><strong>{x.name}.</strong> {x.text}</p>)}
            {isRoguelike && (
              <>
                <p>
                  <strong>Ronda {config.roundNumber ?? 1}{config.isBoss && ', jefe'}.</strong>
                  {personalityInfo && ` Estilo ${personalityInfo.name.toLowerCase()}.`}
                  {s.tempEloDebuff && ` Rival a −${s.tempEloDebuff.amount} ELO durante ${s.tempEloDebuff.movesLeft} jugadas.`}
                  {s.forceBlunderLeft > 0 && ` Fallará ${s.forceBlunderLeft === 1 ? 'su próxima jugada' : `${s.forceBlunderLeft} jugadas`}.`}
                </p>
                {synergies.map((k) => <p key={k}><strong>{SYNERGIES[k].name}.</strong> {SYNERGIES[k].text}</p>)}
                {items.length > 0 && <Fold title="Tus objetos" now={items.length}><ItemList items={items} /></Fold>}
              </>
            )}
            {isCalibration && (
              <p><strong>Nivel estimado: {liveElo} ELO.</strong> Llevas {playerMovesCount} de {CALIBRATION_MIN_MOVES} jugadas.</p>
            )}
            <p>{openingName(s.moves.map((m) => m.after)) ?? 'Sin apertura'}</p>
            <MoveList sans={s.moves.map((m) => m.san)} current={s.moves.length - 1} />
            {s.status === 'playing' && <button className="btn danger" onClick={() => { setMenu(false); useGame.getState().resign() }}>Abandonar</button>}
          </div>
        )}
      </header>

      <div className="board-area">
        {showEval && <EvalBar white={s.whiteWin} label={formatScore(s.whiteScore)} flipped={(flipped ? rivalColor : config.color) === 'b'} />}
        <Board
          fen={shownFen}
          displayFen={displayFen}
          visibleSquares={visSet}
          orientation={flipped ? rivalColor : config.color}
          lastMove={lastNormalMove}
          onMove={canMove ? handleMove : undefined}
          premoveColor={premoveColor}
          shapes={shapes}
          badge={badge}
          selectableSquares={targetingPower?.squares}
          onSelectSquare={targetingPower ? handleSelectTarget : undefined}
          fx={boardFx}
        />
      </div>

      <footer className="game-bottom">
        {s.error && <p role="alert">{s.error}</p>}
        {s.warning ? (
          <div className="ask" role="alert">
            <p><strong>{s.warning.loss >= 20 ? 'Eso es un error grave.' : 'Eso es un error.'}</strong> ¿Seguro?</p>
            <button className="btn primary" autoFocus onClick={() => useGame.getState().confirmWarning(false)}>Cambiar</button>
            <button className="btn" onClick={() => useGame.getState().confirmWarning(true)}>Jugarla</button>
          </div>
        ) : targetingPower ? (
          <div className="ask" role="status">
            <p><strong>{BOARD_POWER_INFO[targetingPower.kind].name}.</strong> {targetingPower.prompt}.</p>
            <button className="btn" onClick={() => setTargetingPower(null)}>Cancelar</button>
          </div>
        ) : pendingConfirm ? (
          <div className="ask" role="status">
            <p><strong>¿Confirmar jugada?</strong></p>
            <button
              className="btn primary"
              autoFocus
              onClick={() => {
                const uci = pendingConfirm
                setPendingConfirm(null)
                void useGame.getState().playerMove(uci)
              }}
            >
              Confirmar
            </button>
            <button className="btn" onClick={() => setPendingConfirm(null)}>Cambiar</button>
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
              <div>
              <p key={rated ? `${mineIndex}-${rated.cls}` : s.notice ?? 'none'} className="praise" aria-live="polite">
                {s.notice ? s.notice : (
                  <>
                    {rated && <><i style={{ background: CLASS_INFO[rated.cls!].color }} />{classLabel(lang, rated.cls!, CLASS_INFO[rated.cls!].label)}{rated.points > 0 && ` +${rated.points}`}</>}
                    {!rated && canMove && (config.localPvp ? (turn === 'w' ? 'Juegan blancas' : 'Juegan negras') : 'Te toca')}
                  </>
                )}
              </p>
              <Captured pieces={taken[config.color]} color={rivalColor} lead={lead > 0 ? lead : 0} />
              </div>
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
            ) : <Powers onBoardPower={handleBoardPower} />}
          </>
        )}
      </footer>
      {s.pendingDraft && <RogueDraft />}
      {s.status === 'over' && <Result />}
    </div>
  )
}
