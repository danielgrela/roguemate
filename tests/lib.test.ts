import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { botPlan, pickMove } from '../src/lib/bot.ts'
import { classifyMove, gameAccuracy, isSacrifice, winPercent } from '../src/lib/classify.ts'
import { isBookPosition, openingName, OPENINGS } from '../src/lib/openings.ts'
import { computeReward, eloMultiplier, movePoints } from '../src/lib/points.ts'
import {
  advanceRun, gameCharges, LAST_RANK, newRun, NO_UPGRADES, relicOffers, START_FEN, startFen, takeRelic, UPGRADES, upgradeCost,
} from '../src/lib/rogue.ts'
import { exchangeGain, hangingPieces } from '../src/lib/see.ts'
import { parseInfo, type Analysis, type Line } from '../src/lib/uci.ts'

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
})
