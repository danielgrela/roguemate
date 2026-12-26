import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { applyBoardPower, BOARD_POWER_KINDS, boardPowerTargets, isPlayable } from '../src/lib/boardPowers.ts'
import { botPlan, pickBlunder, pickMove } from '../src/lib/bot.ts'
import {
  CALIBRATION_MAX_ELO, CALIBRATION_MAX_GAIN, calibrationMoveDelta, eloPresets, finalizeCalibrationElo, nextCalibrationElo, recommendedElo,
} from '../src/lib/calibration.ts'
import { FEN_MOVE_PREFIX, legalDests, materialDiff, PASS_MOVE, replay, toPgn } from '../src/lib/chess.ts'
import { chess960BackRank, chess960Fen, SAVE_SCENARIOS } from '../src/lib/chess960.ts'
import { classifyMove, gameAccuracy, isSacrifice, winPercent } from '../src/lib/classify.ts'
import { buildCoachReport, explainMove } from '../src/lib/coach.ts'
import { ENDGAMES } from '../src/lib/endgames.ts'
import { ITEM_SPRITES } from '../src/lib/itemSprites.ts'
import { isBookPosition, openingName, OPENINGS } from '../src/lib/openings.ts'
import { PIECE_SETS, pieceSvg } from '../src/lib/pieces.ts'
import { computeReward, eloMultiplier, movePoints } from '../src/lib/points.ts'
import { positions } from '../src/lib/review.ts'
import { BIOMES, buildIsland } from '../src/lib/island.ts'
import { LESSONS, nextLesson, ROAD } from '../src/lib/road.ts'
import { randomRivalName, RIVAL_TIERS, rivalQuote, rivalTierForElo } from '../src/lib/rivals.ts'
import {
  advanceRun, BOSS_RULES, defaultEquipped, gameCharges, isLoadoutUpgrade, LAST_RANK, MAX_EQUIPPED, newRun, NO_UPGRADES, relicOffers,
  rivalOptions, sanitizeEquipped, START_FEN, startFen, takeRelic, timeControlForClock, UPGRADES, upgradeCost,
} from '../src/lib/rogue.ts'
import { boardSvg } from '../src/lib/shareCard.ts'
import { BUILTIN_TACTICS } from '../src/lib/tactics.ts'
import { currentStreak, isPuzzleDue } from '../src/store/profile.ts'
import {
  acquireItem, activeSynergies, advanceRoguelikeRun, buildCampfireEvent, checkRogueTrigger, DEFAULT_UNLOCKED_ROGUE_ITEMS, evaluateMoveMissions,
  evaluateProfileMissions, foggedFen, generateSeedCode, isBossRound, matchOpeningMissions, missionForOpening, newRoguelikeRun,
  nextRoguelikeRound, normalizeSeedCode, ROGUE_ITEMS, rogueItemById, roguelikeRoundMultiplier, roguelikeStartFen, rollRogueOffers, roundStart,
  sanitizeUnlockedRogueItems, seededRng, visibleSquares,
} from '../src/lib/roguelike.ts'
import { addStatus, applyMods, freezePieces, restrictedMoves, statusesAfter, triggerFires } from '../src/lib/rogueEffects.ts'
import { pageFor } from '../src/lib/pages.ts'
import { decodeParam, isArrival, type Route } from '../src/lib/router.ts'
import { exchangeGain, hangingPieces } from '../src/lib/see.ts'
import { challengeUrl, DAILY_URL, decodeChallenge, encodeChallenge, problemUrl, seedUrl, SITE_URL } from '../src/lib/shareLink.ts'
import { Engine, parseInfo, type Analysis, type Line } from '../src/lib/uci.ts'

const analysis = (fen: string, ...lines: Line[]): Analysis => ({ fen, depth: 14, lines })
const after = (fen: string, move: string) => {
  const c = new Chess(fen)
  c.move(move)
  return c.fen()
}

describe('intercambios', () => {
  it('no cuenta como ganancia capturar una pieza defendida por otra menor', () => {
    const chess = new Chess('4k3/8/2p5/3n4/8/8/8/3RK3 w - - 0 1')
    expect(exchangeGain(chess, 'd5')).toBe(0)
  })
  it('detecta la pieza colgada aunque no sea el turno de quien la ataca', () => {
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 b - - 0 1'
    expect(hangingPieces(fen, 'b')).toEqual([{ square: 'd5', loss: 3 }])
  })
})

describe('clasificación', () => {
  const legal = '7k/6pp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
  it('la jugada del motor es la mejor', () => {
    const before = analysis(legal, { cp: 100, pv: ['h2h3'] }, { cp: 90, pv: ['g2g3'] })
    expect(classifyMove({ uci: 'h2h3', before, after: analysis(after(legal, 'h3'), { cp: -100, pv: [] }) }).cls).toBe('mejor')
  })
  it('perder toda la ventaja es un error grave', () => {
    const before = analysis(legal, { mate: 1, pv: ['d1d8'] }, { cp: 300, pv: ['h2h3'] })
    const v = classifyMove({ uci: 'd1e1', before, after: analysis(after(legal, 'Re1'), { cp: 300, pv: [] }) })
    expect(v.cls).toBe('grave')
  })
  it('fallar justo después de un fallo del rival es una omisión', () => {
    const before = analysis(legal, { cp: 400, pv: ['d1d8'] }, { cp: 0, pv: ['h2h3'] })
    const v = classifyMove({ uci: 'h2h3', before, after: analysis(after(legal, 'h3'), { cp: 0, pv: [] }), previousLoss: 25 })
    expect(v.cls).toBe('omision')
  })
  it('un sacrificio correcto es brillante y un cambio de damas no lo es', () => {
    // Mate de Legal: el caballo se va dejando la dama colgada.
    const legalTrap = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5'
    expect(isSacrifice(legalTrap, 'f3e5')).toBe(true)
    const before = analysis(legalTrap, { cp: 250, pv: ['f3e5'] }, { cp: 60, pv: ['h2h3'] })
    expect(classifyMove({ uci: 'f3e5', before, after: analysis(after(legalTrap, 'Nxe5'), { cp: -250, pv: [] }) }).cls).toBe('brillante')
    expect(isSacrifice('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1d8')).toBe(false)
  })
  it('perder una pieza a la fuerza no es un sacrificio', () => {
    // Doble de caballo a rey y dama: salga por donde salga el rey, la dama cae.
    const fork = '6k1/8/8/8/8/3n4/8/Q3K3 w - - 0 1'
    for (const m of new Chess(fork).moves({ verbose: true })) expect(isSacrifice(fork, m.lan), m.lan).toBe(false)
    // Torre atrapada en la esquina: mover otra cosa la deja donde ya estaba perdida.
    const trapped = '6k1/6b1/8/8/8/8/PP5P/RN5K w - - 0 1'
    expect(isSacrifice(trapped, 'h2h3')).toBe(false)
  })
  it('apartar el rey de un jaque nunca es brillante ni genial', () => {
    // El rey deja la torre de a1 colgada del alfil, y la otra casilla pierde.
    const check = '4r1k1/6b1/8/8/8/8/3P1P2/R3K3 w - - 0 1'
    for (const m of new Chess(check).moves({ verbose: true })) {
      const before = analysis(check, { cp: 50, pv: [m.lan] }, { cp: -600, pv: ['a1a2'] })
      expect(classifyMove({ uci: m.lan, before, after: analysis(after(check, m.san), { cp: -50, pv: [] }) }).cls, m.lan).toBe('mejor')
    }
  })
  it('con una sola jugada legal es forzada aunque esté en el libro', () => {
    const fen = '7k/8/8/8/8/8/1r6/K7 w - - 0 1'
    expect(new Chess(fen).moves()).toEqual(['Kxb2'])
    const before = analysis(fen, { cp: 0, pv: ['a1b2'] })
    expect(classifyMove({ uci: 'a1b2', before, after: analysis(after(fen, 'Kxb2'), { cp: 0, pv: [] }), isBook: true }).cls).toBe('forzada')
  })
  it('solo es genial la única buena que no salta a la vista', () => {
    const cls = (fen: string, uci: string, second: number) =>
      classifyMove({ uci, before: analysis(fen, { cp: 300, pv: [uci] }, { cp: second, pv: ['h1g1'] }), after: analysis(fen, { cp: -300, pv: [] }), previousLoss: 30 }).cls
    const quiet = '6k1/5ppp/8/8/8/8/5PPP/3R3K w - - 0 1'
    expect(cls(quiet, 'd1d7', 0)).toBe('genial')
    expect(cls(quiet, 'd1d7', 290)).toBe('mejor')
    // Comerse una dama regalada.
    expect(cls('6k1/5ppp/8/3q4/8/8/5PPP/3R3K w - - 0 1', 'd1d5', 0)).toBe('mejor')
    // Retirar la dama atacada por un peón.
    expect(cls('6k1/5ppp/8/4p3/3Q4/8/5PPP/7K w - - 0 1', 'd4d8', 0)).toBe('mejor')
  })
  it('dar mate es siempre la mejor jugada, aunque el motor prefiera otro mate', () => {
    const before = analysis(legal, { mate: 1, pv: ['d1d8'] }, { mate: 1, pv: ['h2h3'] })
    const v = classifyMove({ uci: 'h2h3', before, after: analysis(after(legal, 'h3'), { mate: 0, pv: [] }) })
    expect(v).toMatchObject({ cls: 'mejor', loss: 0 })
  })
  it('la precisión castiga los errores', () => {
    expect(gameAccuracy([0, 0, 0])).toBeCloseTo(100, 0)
    expect(gameAccuracy([0, 0, 60])!).toBeLessThan(50)
    expect(winPercent({ mate: 0 })).toBe(0)
  })
})

describe('aperturas', () => {
  it('todas las líneas del libro son legales', () => {
    for (const [name, line] of OPENINGS) {
      const chess = new Chess()
      for (const san of line.split(' ')) expect(() => chess.move(san), `${name}: ${san}`).not.toThrow()
    }
  })
  it('reconoce la apertura más concreta', () => {
    const chess = new Chess()
    const fens = 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 h3'.split(' ').map((m) => (chess.move(m), chess.fen()))
    expect(openingName(fens)).toBe('Española: variante del cambio')
    expect(isBookPosition(fens.at(-1)!)).toBe(false)
  })
})

describe('puntos', () => {
  it('no premia arrastrar una partida ganada ni las jugadas sopladas', () => {
    expect(movePoints('mejor', 60, false)).toBe(3)
    expect(movePoints('mejor', 99, false)).toBe(0)
    expect(movePoints('brillante', 60, true)).toBe(0)
  })
  it('vale más ganar a alguien más fuerte', () => {
    expect(eloMultiplier(1200, 800)).toBeGreaterThan(eloMultiplier(800, 800))
    expect(eloMultiplier(800, 1600)).toBeLessThan(eloMultiplier(800, 800))
  })
  it('rendirse en la apertura no da nada', () => {
    const base = { movePoints: 8, playerMoves: 5, rivalElo: 1000, playerElo: 1000, extra: [] }
    expect(computeReward({ ...base, outcome: 'loss' }).total).toBe(0)
    expect(computeReward({ ...base, outcome: 'win' }).total).toBe(108)
  })
})

describe('escalada', () => {
  it('cada compra encarece todo lo demás', () => {
    const rewind = UPGRADES[0]
    const first = upgradeCost(rewind, NO_UPGRADES)
    expect(upgradeCost(rewind, { ...NO_UPGRADES, rewind: 1 })).toBeGreaterThan(first * 2)
    expect(upgradeCost(rewind, { ...NO_UPGRADES, hint: 1 })).toBeGreaterThan(first)
  })
  it('ganar los ocho rivales corona', () => {
    let run = newRun(600, NO_UPGRADES)
    for (let r = 1; r <= LAST_RANK; r++) {
      expect(run.options.length).toBe(r % 4 ? 2 : 1)
      run = advanceRun({ ...run, stage: 'playing' }, 'win', 10, 3)
      if (r < LAST_RANK) run = takeRelic(run, run.offers[0])
    }
    expect(run.stage).toBe('won')
    expect(run.earned).toBe(80)
  })
  it('tres derrotas la terminan y las tablas no cuestan vida', () => {
    let run = newRun(600, NO_UPGRADES)
    run = advanceRun(run, 'draw', 0, 3)
    expect(run.lives).toBe(3)
    for (let i = 0; i < 3; i++) run = advanceRun(run, 'loss', 0, 3)
    expect(run.stage).toBe('lost')
  })
  it('las reliquias únicas no se repiten y el silencio anula las ayudas', () => {
    expect(relicOffers({ relics: ['fang'] }, 11)).not.toContain('fang')
    expect(gameCharges({ ...NO_UPGRADES, rewind: 2 }, ['spool'], []).rewind).toBe(3)
    expect(gameCharges({ ...NO_UPGRADES, rewind: 2 }, ['spool'], ['silence']).rewind).toBe(0)
  })
  it('las posiciones con desventaja son legales', () => {
    expect(startFen([], 'w')).toBe(START_FEN)
    expect(new Chess(startFen(['handicap'], 'w')).get('b1')).toBeUndefined()
    expect(new Chess(startFen(['maimed'], 'w')).get('b8')).toBeUndefined()
    expect(new Chess(startFen(['maimed'], 'b')).get('b1')).toBeUndefined()
  })
})

describe('rival', () => {
  it('usa la limitación de Stockfish solo donde existe', () => {
    expect(botPlan(1500).search.uciElo).toBe(1500)
    expect(botPlan(800).search.uciElo).toBeUndefined()
    expect(botPlan(400).randomChance).toBeGreaterThan(botPlan(1000).randomChance)
  })
  it('elige siempre una jugada legal', () => {
    const lines: Line[] = [{ cp: 50, pv: ['e2e4'] }, { cp: 40, pv: ['d2d4'] }]
    for (let i = 0; i < 50; i++) expect(['e2e4', 'd2d4', 'a2a3']).toContain(pickMove(lines, ['a2a3', 'e2e4', 'd2d4'], botPlan(300)))
  })
  it('lee las puntuaciones del protocolo UCI', () => {
    expect(parseInfo('info depth 9 seldepth 14 multipv 2 score mate -3 nodes 1 nps 1 time 1 pv e2e4 e7e5'))
      .toMatchObject({ depth: 9, multipv: 2, mate: -3, pv: ['e2e4', 'e7e5'] })
    expect(parseInfo('info depth 9 multipv 1 score cp 20 lowerbound nodes 1 pv e2e4')).toBeNull()
  })
  it('calcula diferencia de material y destinos legales correctamente', () => {
    const { diff, taken } = materialDiff('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')
    expect(diff).toBe(9)
    expect(taken.w).toContain('q')
    const scenario = '4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1'
    expect(materialDiff(scenario, scenario).taken).toEqual({ w: [], b: [] })
    expect(materialDiff('4k3/8/8/3Q4/8/8/8/4K3 b - - 0 1', scenario).taken).toEqual({ w: ['p'], b: [] })
    const dests = legalDests(new Chess())
    expect(dests.get('e2')).toEqual(['e3', 'e4'])
  })
  it('reutiliza la caché compartida del motor sin volver a buscar', async () => {
    const sent: string[] = []
    let onLine: (l: string) => void = () => {}
    const engine = new Engine({
      send: (cmd) => {
        sent.push(cmd)
        if (cmd === 'uci') queueMicrotask(() => onLine('uciok'))
        if (cmd.startsWith('go ')) {
          queueMicrotask(() => {
            onLine('info depth 10 multipv 1 score cp 35 pv e2e4 e7e5')
            onLine('bestmove e2e4')
          })
        }
      },
      onLine: (cb) => { onLine = cb },
      onError: () => {},
    })
    const opts = { depth: 10, movetime: 500, multipv: 1 }
    const a = await engine.analyze(START_FEN, opts)
    const b = await engine.analyze(START_FEN, opts)
    expect(b).toBe(a)
    expect(sent.filter((c) => c.startsWith('go '))).toHaveLength(1)
  })
})

describe('loadout de 3 mejoras', () => {
  it('solo aplica cargas de las mejoras equipadas, respetando reliquias', () => {
    const owned = { ...NO_UPGRADES, rewind: 2, warn: 3, hint: 2, intent: 1, oracle: 2, brilliant: 1 }
    const charges = gameCharges(owned, ['lens'], [], ['rewind', 'oracle', 'brilliant'])
    expect(charges).toEqual({
      rewind: 2, warn: 0, hint: 1, intent: 0, oracle: 2, hourglass: 0, blunder: 0, brilliant: 1,
    })
  })
  it('migra perfiles antiguos equipando hasta 3 mejoras compradas y filtra pasivas', () => {
    const owned = { ...NO_UPGRADES, rewind: 1, warn: 1, hint: 1, intent: 1, greed: 3, heart: 1 }
    expect(defaultEquipped(owned)).toHaveLength(MAX_EQUIPPED)
    expect(defaultEquipped(owned)).toEqual(['rewind', 'warn', 'hint'])
    expect(sanitizeEquipped(undefined, owned)).toEqual(['rewind', 'warn', 'hint'])
    expect(sanitizeEquipped(['greed', 'rewind', 'rewind', 'xray', 'warn'], owned)).toEqual(['rewind', 'warn'])
  })
})

describe('modo roguelike', () => {
  it('ofrece cartas sin duplicados y respeta la calidad mínima', () => {
    const allIds = ROGUE_ITEMS.map((i) => i.id)
    for (let i = 0; i < 30; i++) {
      const offers = rollRogueOffers(allIds, 3, 2)
      expect(offers).toHaveLength(3)
      expect(new Set(offers).size).toBe(3)
      for (const id of offers) expect(rogueItemById(id).quality).toBeGreaterThanOrEqual(2)
    }
  })
  it('las calidades más altas son más raras independientemente de cuántos objetos haya', () => {
    const allIds = ROGUE_ITEMS.map((i) => i.id)
    const counts = [0, 0, 0, 0, 0]
    let seed = 42
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    for (let i = 0; i < 2000; i++) {
      for (const id of rollRogueOffers(allIds, 1, 0, rng)) counts[rogueItemById(id).quality]++
    }
    expect(counts[0]).toBeGreaterThan(counts[1])
    expect(counts[1]).toBeGreaterThan(counts[2])
    expect(counts[2]).toBeGreaterThan(counts[3])
    expect(counts[3]).toBeGreaterThan(counts[4])
  })
  it('avanza a hoguera al ganar, sube ronda al salir, mantiene vidas en tablas y termina al agotar vidas', () => {
    let run = newRoguelikeRun(800, { ...NO_UPGRADES, heart: 1 })
    expect(run.lives).toBe(3)
    expect(run.round).toBe(1)
    run = advanceRoguelikeRun({ ...run, stage: 'playing' }, 'win', 60)
    expect(run.stage).toBe('shop')
    expect(run.gold).toBeGreaterThan(0)
    expect(run.roundsWon).toBe(1)
    run = nextRoguelikeRound(run)
    expect(run.round).toBe(2)
    expect(run.rival.elo).toBeGreaterThan(800)
    run = advanceRoguelikeRun({ ...run, stage: 'playing' }, 'draw', 40)
    expect(run.lives).toBe(3)
    expect(run.round).toBe(2)
    for (let i = 0; i < 3; i++) run = advanceRoguelikeRun({ ...run, stage: 'playing' }, 'loss', 0)
    expect(run.stage).toBe('lost')
    expect(roguelikeRoundMultiplier(1)).toBe(1)
    expect(roguelikeRoundMultiplier(5)).toBeGreaterThan(1.4)
  })
  it('genera FEN legales para maldiciones (Caos 960, Niebla, Sin enroque, Sin caballo) y sinergias', () => {
    const rng = seededRng('daily-2026-12-24')
    const shuffled = roguelikeStartFen('shuffled', 'w', [], rng)
    expect(() => new Chess(shuffled)).not.toThrow()
    expect(shuffled.split(' ')[2]).toBe('-')
    const headless = roguelikeStartFen('headless', 'w', [{ op: 'remove', side: 'own', piece: 'p' }], rng)
    expect(new Chess(headless).get('b1')).toBeUndefined()
    expect(new Chess(headless).get('f2')).toBeUndefined()
    const vis = visibleSquares(START_FEN, 'w')
    expect(vis.has('e2')).toBe(true)
    expect(vis.has('e8')).toBe(false)
    const fogged = foggedFen(START_FEN, 'w')
    expect(new Chess(fogged).get('a8')).toBeUndefined()
    expect(new Chess(fogged).get('e8')?.type).toBe('k')
    expect(activeSynergies(['d6', 'dado_astillado'])).toContain('fortuna')
    expect(isBossRound(3)).toBe(true)
    expect(isBossRound(2)).toBe(false)
  })
  it('dispara como máximo 3 drafts por partida con cooldown de 6 jugadas', () => {
    expect(checkRogueTrigger({ playerMoves: 5, lastDraftMove: 0, draftsCount: 0, promoted: true })?.minQuality).toBe(2)
    expect(checkRogueTrigger({ playerMoves: 4, lastDraftMove: 0, draftsCount: 0, captured: 'n' })).not.toBeNull()
    expect(checkRogueTrigger({ playerMoves: 8, lastDraftMove: 4, draftsCount: 1, captured: 'r' })).toBeNull()
    expect(checkRogueTrigger({ playerMoves: 10, lastDraftMove: 4, draftsCount: 1, captured: 'r' })).not.toBeNull()
    expect(checkRogueTrigger({ playerMoves: 8, lastDraftMove: 0, draftsCount: 0 })).not.toBeNull()
    expect(checkRogueTrigger({ playerMoves: 16, lastDraftMove: 0, draftsCount: 3, promoted: true })).toBeNull()
  })
  it('mantiene siempre el pool base desbloqueado, El D6, dados y catálogo consistente', () => {
    const clean = sanitizeUnlockedRogueItems(undefined)
    for (const id of DEFAULT_UNLOCKED_ROGUE_ITEMS) expect(clean).toContain(id)
    expect(ROGUE_ITEMS.length).toBe(308)
    expect(DEFAULT_UNLOCKED_ROGUE_ITEMS.length).toBe(33)
    expect(rogueItemById('d6').quality).toBe(4)
    expect(rogueItemById('d6').effect.freeReroll).toBe(true)
    expect(rogueItemById('dado_astillado').effect.rerolls).toBe(1)
    expect(rogueItemById('dado_hueso').effect.rerolls).toBe(2)
    expect(rogueItemById('dado_casino').effect.rerolls).toBe(3)
    const ids = new Set(ROGUE_ITEMS.map((i) => i.id))
    expect(ids.size).toBe(ROGUE_ITEMS.length)
    ROGUE_ITEMS.forEach((item, idx) => {
      expect(item.numId).toBe(idx + 1)
      if (!item.unlockedByDefault) expect(item.mission).toBeDefined()
    })
    // Los poderes de resurrección completa y conversión de pieza rival son Q4.
    const resurrects = ROGUE_ITEMS.filter((i) => i.effect.powers?.includes('resurrect_any'))
    const converts = ROGUE_ITEMS.filter((i) => i.effect.powers?.some((k) => k === 'convert_any' || k === 'convert_minor'))
    expect(resurrects.length).toBeGreaterThan(0)
    expect(converts.length).toBeGreaterThan(0)
    for (const i of [...resurrects, ...converts]) expect(i.quality).toBe(4)
  })
  it('todas las misiones de apertura coinciden con el libro y detectan el desbloqueo en vivo', () => {
    const openingNames = new Set(OPENINGS.map(([name]) => name))
    const openingMissions = ROGUE_ITEMS.filter((i) => i.mission?.check.type === 'opening')
    expect(openingMissions.length).toBeGreaterThanOrEqual(90)
    for (const item of openingMissions) {
      expect(openingNames.has(item.mission!.param!), item.id).toBe(true)
      expect(matchOpeningMissions(item.mission!.param!, [])).toContain(item.id)
    }
    expect(matchOpeningMissions('Italiana: Giuoco Piano', [])).toContain('aire_italiano')
    expect(missionForOpening('Apertura Italiana', [])?.id).toBe('aire_italiano')
    expect(missionForOpening('Apertura Italiana', ['aire_italiano', 'ext_q0_italiana'])).toBeUndefined()
  })
  it('evalúa misiones de técnicas en vivo y de perfil correctamente', () => {
    const chess = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    const castle = chess.move('O-O')
    const hit = evaluateMoveMissions(
      {
        mine: true, playerColor: 'w', move: castle, opening: null,
        playerMoveCount: 5, playerCaptures: 0, playerChecks: 0, bookMoves: 0, isCheckmate: false,
      },
      [],
    )
    expect(hit).toContain('reloj_favor')
    expect(hit).toContain('tec_enroque_rapido')
    expect(hit).toContain('tec_enroque_relampago')

    const profHits = evaluateProfileMissions(
      { puzzlesSolved: 3, rogueRound: 3, climbRank: 4, totalWins: 5, totalGames: 10, totalBrilliants: 2 },
      [],
    )
    expect(profHits).toContain('ojo_clinico')
    expect(profHits).toContain('clarividencia')
    expect(profHits).toContain('esc_rank_4')
    expect(profHits).toContain('bri_2')
  })
  it('los poderes de tablero (resucitar y convertir) producen FEN legales y reproducibles', () => {
    // Blancas han perdido su dama y tienen hueco libre en su campo.
    const fenLostQueen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'
    const res = applyBoardPower(fenLostQueen, 'w', 'resurrect_any')
    expect('fen' in res).toBe(true)
    if ('fen' in res) {
      expect(materialDiff(res.fen).diff).toBe(0)
      const replayed = replay(fenLostQueen, [`${FEN_MOVE_PREFIX}${res.fen}`])
      expect(replayed.fen()).toBe(res.fen)
    }

    // Convertir un peón o pieza menor rival en propia manteniendo legalidad.
    const fenConvert = '4k3/8/8/3n4/8/8/P7/4K3 w - - 0 1'
    const conv = applyBoardPower(fenConvert, 'w', 'convert_minor')
    expect('fen' in conv).toBe(true)
    if ('fen' in conv) {
      const board = new Chess(conv.fen)
      expect(board.get('d5')).toEqual({ type: 'n', color: 'w' })
    }
  })
})

describe('efectos de los objetos', () => {
  const pieces = (fen: string, letter: string) => fen.split(' ')[0].split(letter).length - 1

  it('los cambios de tablero quitan, transforman y roban piezas', () => {
    expect(pieces(applyMods(START_FEN, 'w', [{ op: 'remove', side: 'rival', piece: 'n' }]), 'n')).toBe(1)
    const crowned = applyMods(START_FEN, 'w', [{ op: 'remove', side: 'own', piece: 'r' }, { op: 'turn', side: 'own', piece: 'p', into: 'q' }])
    expect(pieces(crowned, 'Q')).toBe(2)
    // Sin torre en a1 no se puede conservar el enroque largo.
    expect(crowned.split(' ')[2]).toBe('Kkq')
    // El motor no admite una segunda dama con los ocho peones: el cambio se descarta entero.
    expect(applyMods(START_FEN, 'w', [{ op: 'turn', side: 'own', piece: 'r', into: 'q' }])).toBe(START_FEN)
    expect(applyMods(START_FEN, 'w', [{ op: 'no_castle' }]).split(' ')[2]).toBe('KQ')
    const noQueens = applyMods(START_FEN, 'w', [{ op: 'trade', own: 'q', rival: 'q' }])
    expect(pieces(noQueens, 'q') + pieces(noQueens, 'Q')).toBe(0)
    expect(applyMods(noQueens, 'w', [{ op: 'trade', own: 'q', rival: 'q' }])).toBe(noQueens)
  })

  it('una pieza paralizada no mueve, y el efecto se rompe si no queda otra jugada', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    const frozen = freezePieces(fen, 'w', [], [{ piece: 'n', turns: 2 }])
    expect(frozen).toEqual([{ square: 'b8', kind: 'frozen', turns: 2 }])
    const allowed = restrictedMoves(fen, 'w', frozen)!
    expect(allowed).toHaveLength(18)
    expect(allowed.some((m) => m.startsWith('b8'))).toBe(false)
    // Solo la torre puede tapar el jaque: paralizada, debe poder mover igualmente.
    const forced = '4r1k1/5ppp/8/8/8/8/8/R3K3 b - - 0 1'
    expect(restrictedMoves(forced, 'w', [{ square: 'e8', kind: 'frozen', turns: 1 }])).not.toBeNull()
    const onlyRook = '6k1/4rppp/8/8/8/8/8/R4K2 w - - 0 1'
    const check = new Chess(onlyRook)
    check.move('Ra8+')
    expect(restrictedMoves(check.fen(), 'w', [{ square: 'e7', kind: 'frozen', turns: 1 }])).toBeNull()
  })

  it('el escudo impide la captura, sigue a la pieza y se gasta con las jugadas del rival', () => {
    const chess = new Chess('4k3/8/8/3p4/8/8/8/2N1K3 w - - 0 1')
    const move = chess.move('Nd3')
    let list = statusesAfter([{ square: 'c1', kind: 'shielded', turns: 2 }], move, 'w', chess.fen())
    expect(list).toEqual([{ square: 'd3', kind: 'shielded', turns: 2 }])
    const reply = chess.move('d4')
    list = statusesAfter(list, reply, 'w', chess.fen())
    expect(list[0].turns).toBe(1)
    chess.load('4k3/8/8/8/4p3/3N4/8/4K3 b - - 0 1')
    expect(restrictedMoves(chess.fen(), 'w', list)).not.toContain('e4d3')
    expect(addStatus(list, { square: 'd3', kind: 'shielded', turns: 3 })).toEqual([{ square: 'd3', kind: 'shielded', turns: 4 }])
  })

  it('el escudo sigue a la torre al enrocar', () => {
    const chess = new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
    const move = chess.move('O-O')
    expect(statusesAfter([{ square: 'h1', kind: 'shielded', turns: 2 }], move, 'w', chess.fen())[0].square).toBe('f1')
  })

  it('los disparadores distinguen quién mueve y qué se captura', () => {
    const chess = new Chess('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1')
    const move = chess.move('exd5')
    const event = { move, mine: true, inCheck: false, playerMoves: 6 }
    expect(triggerFires({ when: 'capture', piece: 'n', gain: {} }, event)).toBe(true)
    expect(triggerFires({ when: 'capture', piece: 'q', gain: {} }, event)).toBe(false)
    expect(triggerFires({ when: 'capture_with', piece: 'p', gain: {} }, event)).toBe(true)
    expect(triggerFires({ when: 'every', moves: 3, gain: {} }, event)).toBe(true)
    expect(triggerFires({ when: 'lost', gain: {} }, { ...event, mine: false })).toBe(true)
  })

  it('cualquier combinación de poderes y objetos deja una posición que el motor acepta', () => {
    const rng = seededRng('efectos')
    const mods = ROGUE_ITEMS.flatMap((i) => i.effect.mods ?? [])
    const used = new Set<string>()
    for (let game = 0; game < 40; game++) {
      const me = game % 2 ? 'b' : 'w'
      const chess = new Chess(applyMods(START_FEN, me, [mods[game % mods.length]], rng))
      for (let ply = 0; ply < 50 && !chess.isGameOver(); ply++) {
        if (chess.turn() === me && rng() < 0.4) {
          const kind = BOARD_POWER_KINDS[Math.floor(rng() * BOARD_POWER_KINDS.length)]
          const targets = boardPowerTargets(chess.fen(), me, kind)
          if ('squares' in targets) {
            const res = applyBoardPower(chess.fen(), me, kind, targets.squares[Math.floor(rng() * targets.squares.length)], START_FEN, rng)
            expect('fen' in res, kind).toBe(true)
            if ('fen' in res) {
              expect(isPlayable(res.fen), `${kind}: ${res.fen}`).toBe(true)
              chess.load(res.fen)
              used.add(kind)
            }
          }
        }
        const moves = chess.moves()
        chess.move(moves[Math.floor(rng() * moves.length)])
      }
    }
    expect([...used].sort()).toEqual([...BOARD_POWER_KINDS].sort())
  }, 60_000)

  it('todos los objetos hacen algo y lo cuentan', () => {
    for (const item of ROGUE_ITEMS) {
      // Los cambios que se repiten cada ronda tienen que caber en la posición inicial.
      if (item.effect.mods && item.scope === 'run') {
        for (const color of ['w', 'b'] as const) {
          item.effect.mods.reduce((fen, mod) => {
            const next = applyMods(fen, color, [mod])
            expect(next, `${item.name}, ${color}`).not.toBe(fen)
            return next
          }, START_FEN)
        }
      }
      expect(item.text, item.id).toBeTruthy()
      expect(item.text, item.id).not.toMatch(/undefined|NaN|: *$/)
      expect(item.tags.length, item.id).toBeGreaterThan(0)
    }
  })

  it('lo comprado en la hoguera se estrena en la siguiente ronda', () => {
    const run = acquireItem(acquireItem(newRoguelikeRun(900, NO_UPGRADES), 'susurro'), 'muro_frances')
    expect(run.nextItems).toEqual(['susurro'])
    expect(run.runItems).toEqual(['muro_frances'])
    const begin = roundStart(run.runItems, run.nextItems!, 'classic')
    expect(begin.charges.hint).toBe(2)
    expect(begin.powers).toEqual(['shield'])
    expect(acquireItem({ ...run, lives: 4 }, 'fortaleza_real').lives).toBe(4)
  })

  it('un despiste pierde material de verdad', () => {
    const lines: Line[] = [{ cp: 50, pv: ['a'] }, { cp: 20, pv: ['b'] }, { cp: -200, pv: ['c'] }]
    expect(pickBlunder(lines)).toBe('c')
    expect(pickBlunder(lines.slice(0, 2))).toBe('b')
  })
})

describe('saltos de turno en historial y análisis', () => {
  it('reproduce jugadas con salto de turno y exporta PGN válido sin fallar', () => {
    const moves = ['e2e4', PASS_MOVE, 'd2d4', 'e7e5']
    const chess = replay(START_FEN, moves)
    expect(chess.get('e4')?.type).toBe('p')
    expect(chess.get('d4')?.type).toBe('p')
    expect(chess.get('e5')?.type).toBe('p')
    expect(chess.turn()).toBe('w')

    const { fens, sans } = positions({ startFen: START_FEN, moves })
    expect(fens).toHaveLength(moves.length + 1)
    expect(sans).toEqual(['e4', '—', 'd4', 'e5'])

    const pgn = toPgn({ white: 'Tú', black: 'Centinela', date: Date.now(), result: '*', startFen: START_FEN, moves }, START_FEN)
    expect(pgn).toContain('{Salto de turno}')
    expect(pgn).toContain('e4')
    expect(pgn).toContain('d4')
  })
})

describe('recomendaciones de ELO y calibración dinámica', () => {
  it('calcula el ELO recomendado y los atajos por modo según tu ELO actual', () => {
    expect(recommendedElo('run', 1200)).toBe(1050)
    expect(recommendedElo('roguelike', 1200)).toBe(1100)
    expect(recommendedElo('free', 1200)).toBe(1200)
    expect(recommendedElo('run', 300)).toBe(250)

    const presets = eloPresets('run', 1200)
    expect(presets.map((p) => p.elo)).toEqual([900, 1050, 1200])
  })

  it('ajusta el ELO jugada a jugada según la calidad y respeta libro/forzadas y límites', () => {
    expect(calibrationMoveDelta('libro', 1)).toBe(0)
    expect(calibrationMoveDelta('forzada', 3)).toBe(0)
    expect(calibrationMoveDelta('mejor', 2)).toBeGreaterThan(0)
    expect(calibrationMoveDelta('grave', 2)).toBeLessThan(0)
    expect(calibrationMoveDelta('mejor', 2)).toBeGreaterThan(calibrationMoveDelta('mejor', 20))

    expect(nextCalibrationElo(800, 'brillante', 2)).toBeGreaterThan(800)
    expect(nextCalibrationElo(800, 'grave', 2)).toBeLessThan(800)
    expect(nextCalibrationElo(250, 'grave', 1)).toBe(250)
    expect(nextCalibrationElo(CALIBRATION_MAX_ELO, 'brillante', 1)).toBe(CALIBRATION_MAX_ELO)
  })

  it('calcula el ELO final combinando evolución en vivo, precisión y resultado sin inflar contra bots débiles', () => {
    const strongWin = finalizeCalibrationElo({
      initialElo: 800,
      liveElo: 950,
      losses: [0, 0.5, 1, 0, 1.5, 0, 0.5, 0, 1, 0],
      outcome: 'win',
      playerMoves: 12,
    })
    expect(strongWin).toBeGreaterThan(900)
    expect(strongWin).toBeLessThanOrEqual(800 + CALIBRATION_MAX_GAIN)

    const weakLoss = finalizeCalibrationElo({
      initialElo: 1200,
      liveElo: 800,
      losses: [15, 25, 30, 12, 20, 18, 25, 15, 30, 20],
      outcome: 'loss',
      playerMoves: 12,
    })
    expect(weakLoss).toBeLessThan(800)

    // Abandono inmediato mantiene el nivel orientativo elegido.
    const instantQuit = finalizeCalibrationElo({
      initialElo: 1200,
      liveElo: 1200,
      losses: [],
      outcome: 'loss',
      playerMoves: 1,
    })
    expect(instantQuit).toBe(1200)

    // Finalización manual tras 10 jugadas tiene en cuenta la ventaja actual.
    const advantageFinish = finalizeCalibrationElo({
      initialElo: 1000,
      liveElo: 1100,
      losses: [1, 1, 2, 1, 0, 1, 2, 1, 1, 0],
      outcome: 'finished',
      playerMoves: 10,
      playerWinPercent: 80,
    })
    const disadvantageFinish = finalizeCalibrationElo({
      initialElo: 1000,
      liveElo: 1100,
      losses: [1, 1, 2, 1, 0, 1, 2, 1, 1, 0],
      outcome: 'finished',
      playerMoves: 10,
      playerWinPercent: 20,
    })
    expect(advantageFinish).toBeGreaterThan(disadvantageFinish)
  })
})

describe('balanza pasiva, ritmos de tiempo y nombres de rivales', () => {
  it('Balanza es una mejora pasiva y no ocupa hueco equipable', () => {
    const evalbar = UPGRADES.find((u) => u.id === 'evalbar')!
    expect(evalbar.category).toBe('meta')
    expect(isLoadoutUpgrade('evalbar')).toBe(false)
    expect(sanitizeEquipped(['evalbar', 'rewind'], { ...NO_UPGRADES, evalbar: 1, rewind: 1 })).toEqual(['rewind'])
  })

  it('asigna cada reloj a su modo de tiempo correspondiente', () => {
    expect(timeControlForClock(3, 2)).toBe('blitz3')
    expect(timeControlForClock(5, 0)).toBe('blitz5')
    expect(timeControlForClock(10, 0)).toBe('rapid10')
    expect(timeControlForClock(15, 10)).toBe('classic15')
    expect(timeControlForClock(0, 0)).toBe('none')
  })

  it('elige nombres graciosos según la franja de ELO y evita duplicados', () => {
    const lowTier = rivalTierForElo(400)
    const highTier = rivalTierForElo(2300)
    expect(lowTier.names).toContain('Joven aprendiz')
    expect(highTier.names).toContain('Carlus Magsen')
    expect(RIVAL_TIERS.length).toBeGreaterThanOrEqual(6)

    const first = randomRivalName(800, () => 0)
    const second = randomRivalName(800, () => 0, [first])
    expect(second).not.toBe(first)
    expect(rivalQuote('start').length).toBeGreaterThan(0)
  })

  it('todos los finales y tácticas offline tienen FEN y jugadas legales', () => {
    for (const e of ENDGAMES) {
      expect(() => new Chess(e.fen), e.id).not.toThrow()
    }
    for (const t of BUILTIN_TACTICS) {
      const c = new Chess(t.fen)
      expect(() => c.move({ from: t.best.slice(0, 2), to: t.best.slice(2, 4), promotion: t.best[4] }), t.id).not.toThrow()
    }
  })

  it('los jefes reciben una regla única y los estilos de piezas generan SVG válidos', () => {
    const [boss] = rivalOptions(1000, 4, [], () => 0)
    expect(boss.bossRule).toBeDefined()
    expect(BOSS_RULES[boss.bossRule!]).toBeDefined()

    for (const set of PIECE_SETS) {
      expect(pieceSvg('q', 'w', set.id)).toContain('<svg')
    }
  })

  it('calcula correctamente SRS y racha diaria de actividad', () => {
    const now = Date.now()
    expect(isPuzzleDue({ id: '1', fen: START_FEN, best: 'e2e4', played: 'a2a3', date: now, solved: false }, now)).toBe(true)
    expect(isPuzzleDue({ id: '2', fen: START_FEN, best: 'e2e4', played: 'a2a3', date: now, solved: true, level: 1, nextReview: now + 10_000 }, now)).toBe(false)
    expect(isPuzzleDue({ id: '3', fen: START_FEN, best: 'e2e4', played: 'a2a3', date: now, solved: true, level: 1, nextReview: now - 10_000 }, now)).toBe(true)

    expect(currentStreak(['2026-12-22', '2026-12-23', '2026-12-24'], '2026-12-24')).toBe(3)
    expect(currentStreak(['2026-12-20', '2026-12-24'], '2026-12-24')).toBe(1)
    expect(currentStreak(['2026-12-20'], '2026-12-24')).toBe(0)
  })
})

describe('dibujos de los objetos', () => {
  it('cada objeto tiene el suyo', () => {
    const owners = new Map<string, string>()
    for (const item of ROGUE_ITEMS) {
      expect(owners.get(item.sprite), `${item.name} repite el dibujo «${item.sprite}»`).toBeUndefined()
      expect(ITEM_SPRITES).toContain(item.sprite)
      owners.set(item.sprite, item.name)
    }
  })
})

describe('camino de aprendizaje', () => {
  it('enseña cada apertura del libro una sola vez', () => {
    const names = LESSONS.map((l) => l.name)
    expect(new Set(names).size).toBe(names.length)
    expect([...names].sort()).toEqual([...new Set(OPENINGS.map(([name]) => name))].sort())
  })
  it('el alumno mueve al menos una vez en cada lección', () => {
    for (const l of LESSONS) expect(l.moves.length, l.name).toBeGreaterThanOrEqual(l.color === 'w' ? 1 : 2)
  })
  it('sigue por la primera sin hacer', () => {
    expect(nextLesson(new Set())).toBe(LESSONS[0])
    expect(nextLesson(new Set([LESSONS[0].name, LESSONS[2].name]))).toBe(LESSONS[1])
    expect(nextLesson(new Set(LESSONS.map((l) => l.name)))).toBeUndefined()
  })
})

describe('islas del camino', () => {
  it('hay un paisaje por unidad y siempre sale igual', () => {
    expect(BIOMES.length).toBe(ROAD.length)
    const build = () => buildIsland(0, ROAD[0].lessons.length, 'p')
    const shape = (svg: string) => svg.replace(/luz\d+/g, '')
    expect(shape(build().land(2))).toBe(shape(build().land(2)))
  })
  it('cada isla coloca todas sus lecciones, de arriba abajo y dentro del ancho de un móvil', () => {
    ROAD.forEach((unit, u) => {
      const { spots, goal, height } = buildIsland(u, unit.lessons.length, 'k')
      expect(spots).toHaveLength(unit.lessons.length)
      ;[...spots, goal].forEach(({ x, y }, i, all) => {
        expect(Math.abs(x)).toBeLessThanOrEqual(104)
        expect(y).toBeGreaterThan(i ? all[i - 1].y : 0)
        expect(y).toBeLessThan(height)
      })
    })
  })
  it('el camino dorado crece con lo aprendido', () => {
    const { land } = buildIsland(3, 6, 'r')
    const gold = (n: number) => land(n).split('walked').length
    expect(gold(0)).toBeLessThan(gold(3))
    expect(gold(3)).toBeLessThan(gold(7))
  })
})

describe('Roadmap v2: clases, eventos, semillas, objetivos, entrenador, 960 y retos por enlace', () => {
  it('genera y normaliza semillas compartibles reproducibles y aplica clases iniciales', () => {
    const seed = generateSeedCode(seededRng('demo'))
    expect(seed).toMatch(/^RUN-[A-Z0-9]{4}$/)
    expect(normalizeSeedCode(' run-ab12 ')).toBe('RUN-AB12')

    const runA = newRoguelikeRun(900, NO_UPGRADES, Math.random, { seed: 'RUN-TEST', classId: 'gambit' })
    const runB = newRoguelikeRun(900, NO_UPGRADES, Math.random, { seed: 'RUN-TEST', classId: 'gambit' })
    expect(runA.rival).toEqual(runB.rival)
    expect(runA.gold).toBe(35)
    expect(runA.rerolls).toBe(1)

    const scholar = newRoguelikeRun(900, NO_UPGRADES, Math.random, { classId: 'scholar' })
    expect(scholar.lives).toBe(1)

    const ev = buildCampfireEvent(DEFAULT_UNLOCKED_ROGUE_ITEMS, [], 2, seededRng('ev-1'))
    expect(ev).toBeDefined()
    expect(['blacksmith', 'altar', 'pact']).toContain(ev!.kind)
  })

  it('permite elegir casilla objetivo explícita en poderes de tablero', () => {
    const fen = '4k3/pp6/8/8/8/8/PP6/4K3 w - - 0 1'
    const targets = boardPowerTargets(fen, 'w', 'promote_pawn')
    expect('squares' in targets).toBe(true)
    if ('squares' in targets) {
      expect(targets.squares).toContain('a2')
      expect(targets.squares).toContain('b2')
      const res = applyBoardPower(fen, 'w', 'promote_pawn', 'a2')
      expect('fen' in res).toBe(true)
      if ('fen' in res) {
        const afterChess = new Chess(res.fen)
        expect(afterChess.get('a2')?.type).toBe('r')
        expect(afterChess.get('b2')?.type).toBe('p')
      }
    }
  })

  it('explica errores humanos y construye el informe del entrenador', () => {
    // Blanca deja su dama en e4 sin defensa frente a un peón/torre negra.
    const fen = '4k3/4r3/8/8/8/8/4Q3/4K3 w - - 0 1'
    const why = explainMove({
      beforeFen: fen,
      playedUci: 'e2e4',
      bestUci: 'e2e7',
      cls: 'grave',
      loss: 40,
      scoreAfter: { cp: -900 },
    })
    expect(why).toBeTruthy()
    expect(why!.toLowerCase()).toContain('dama')

    const report = buildCoachReport(
      [
        {
          id: '1', date: 1, mode: 'free', white: 'Yo', black: 'Rival', playerColor: 'w', startFen: START_FEN,
          moves: Array(64).fill('e2e4'), result: '0-1', outcome: 'loss', reason: 'jaque mate', points: 0, opening: 'Apertura Italiana',
        },
        {
          id: '2', date: 2, mode: 'free', white: 'Yo', black: 'Rival', playerColor: 'w', startFen: START_FEN,
          moves: Array(64).fill('e2e4'), result: '0-1', outcome: 'loss', reason: 'jaque mate', points: 0, opening: 'Apertura Italiana',
        },
        {
          id: '3', date: 3, mode: 'free', white: 'Yo', black: 'Rival', playerColor: 'w', startFen: START_FEN,
          moves: Array(20).fill('e2e4'), result: '1-0', outcome: 'win', reason: 'jaque mate', points: 10, opening: 'Defensa Siciliana',
        },
      ],
      ['Apertura Italiana'],
    )
    expect(report.weakestPhase).toBe('final')
    expect(report.bestOpening).toBeNull()
    expect(report.worstOpening?.name).toBe('Apertura Italiana')
    expect(report.repertoireStats[0]?.name).toBe('Apertura Italiana')
  })

  it('genera posiciones Chess960 válidas (incluyendo la clásica #518) y escenarios legales', () => {
    expect(chess960BackRank(518)).toBe('rnbqkbnr')
    for (const idx of [0, 123, 518, 959]) {
      const { fen } = chess960Fen(idx)
      expect(() => new Chess(fen)).not.toThrow()
      const rank = chess960BackRank(idx)
      const bishops = [...rank].map((c, i) => (c === 'b' ? i : -1)).filter((i) => i >= 0)
      expect(bishops[0] % 2).not.toBe(bishops[1] % 2)
      const rooks = [...rank].map((c, i) => (c === 'r' ? i : -1)).filter((i) => i >= 0)
      const king = rank.indexOf('k')
      expect(king).toBeGreaterThan(rooks[0])
      expect(king).toBeLessThan(rooks[1])
    }
    for (const sc of SAVE_SCENARIOS) {
      const chess = new Chess(sc.fen)
      expect(chess.turn(), sc.id).toBe(sc.color)
      // «Salva la posición» no puede empezar con un mate en una a favor de quien juega.
      expect(chess.moves().some((m) => m.endsWith('#')), sc.id).toBe(false)
    }
  })

  it('explica las jugadas con figuritas y sin tutear, porque también comenta las del rival', () => {
    const why = explainMove({
      beforeFen: 'r1b1kbnr/pppp1ppp/8/4N1q1/2BnP3/8/PPPP1PPP/RNBQK2R w KQkq - 1 5',
      playedUci: 'e5f7',
      bestUci: 'c4f7',
      cls: 'grave',
      loss: 28,
      scoreAfter: { cp: -455 },
    })
    expect(why).toContain('♝')
    expect(why).not.toMatch(/Bxf7|\btu\b/)
  })

  it('ignora parámetros de ruta mal codificados', () => {
    expect(decodeParam('semilla%3ARUN-TEST')).toBe('semilla:RUN-TEST')
    expect(decodeParam('%E0%A4%A')).toBeUndefined()
    expect(decodeParam()).toBeUndefined()
  })

  it('codifica y decodifica retos por enlace y rechaza FEN inválidos', () => {
    const payload = encodeChallenge({ fen: START_FEN, best: 'e2e4', title: 'Reto de prueba', elo: 1200 })
    const decoded = decodeChallenge(payload)
    expect(decoded).toEqual({ fen: START_FEN, best: 'e2e4', title: 'Reto de prueba', elo: 1200 })
    expect(decodeChallenge('invalido!!!')).toBeNull()
  })
})

describe('enlaces compartidos', () => {
  const parts = (url: string) => {
    expect(url.startsWith(`${SITE_URL}#/`)).toBe(true)
    const hash = url.slice(SITE_URL.length)
    expect(isArrival(hash)).toBe(true)
    const [route, param] = hash.slice(2).split('/')
    return [route as Route, param] as const
  }

  it('llevan al dominio público y abren su pantalla', () => {
    expect(pageFor(...parts(DAILY_URL))).toEqual({ section: 'problemas', tab: 'daily' })
    expect(pageFor(...parts(problemUrl(123)))).toEqual({ section: 'problemas', tab: 'free' })
    const [route, param] = parts(seedUrl('DAILY-2026-12-25'))
    expect(pageFor(route, param)).toEqual({ section: 'jugar', tab: 'roguelike' })
    expect(decodeParam(param)).toBe('semilla:DAILY-2026-12-25')
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
    const [challenge, payload] = parts(challengeUrl({ fen, best: 'd1d8' }))
    expect(challenge).toBe('reto')
    expect(decodeChallenge(payload)).toMatchObject({ fen, best: 'd1d8' })
  })

  it('no toma por enlace la portada ni una partida en curso', () => {
    for (const hash of ['', '#/jugar', '#/partida', '#/analisis/abc']) expect(isArrival(hash)).toBe(false)
  })
})

describe('tarjeta de compartir', () => {
  const card = { stats: [], pieceSet: 'classic' as const, board: { light: '#eee', dark: '#777' } }
  const mate = '1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17'

  it('dibuja todas las piezas y marca la última jugada y el jaque', () => {
    const svg = boardSvg({ ...card, fen: mate, orientation: 'w', lastMove: { from: 'd1', to: 'd8' } })
    expect(svg.match(/<ellipse/g)).toHaveLength(20)
    expect(svg.match(/<path fill="#ffc857"/g)).toHaveLength(2)
    expect(svg.match(/<path fill="#e0705c"/g)).toHaveLength(1)
  })

  it('pone delante el lado de quien juega y admite posiciones sin rey', () => {
    const near = (orientation: 'w' | 'b') => boardSvg({ ...card, fen: '8/8/8/8/8/8/8/7R w - - 0 1', orientation }).match(/<ellipse cx="(\d+)" cy="(\d+)"/)!.slice(1).map(Number)
    expect(near('w')[1]).toBeGreaterThan(near('b')[1])
  })
})
