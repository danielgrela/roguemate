import { Chess, type PieceSymbol } from 'chess.js'
import type { SavedGame } from '../store/profile.ts'
import { figurine, isSpecialMove, uciParts } from './chess.ts'
import type { MoveClass } from './classify.ts'
import { hangingPieces } from './see.ts'

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'el peón',
  n: 'el caballo',
  b: 'el alfil',
  r: 'la torre',
  q: 'la dama',
  k: 'el rey',
}

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

/**
 * Genera una explicación humana breve en español de por qué una jugada fue buena o mala,
 * usando heurísticas locales (chess.js + SEE) sin necesidad de servidor.
 * Se muestra también en las jugadas del rival: los textos no deben tutear al autor de la jugada.
 */
export function explainMove(params: {
  beforeFen: string
  playedUci: string
  bestUci?: string
  cls: MoveClass
  loss: number
  scoreAfter?: { cp?: number; mate?: number }
}): string | null {
  const { beforeFen, playedUci, bestUci, cls, loss, scoreAfter } = params
  if (!playedUci || isSpecialMove(playedUci)) return null

  try {
    const before = new Chess(beforeFen)
    const mover = before.turn()
    const rival = mover === 'w' ? 'b' : 'w'
    const played = before.move(uciParts(playedUci))
    if (!played) return null
    const afterFen = before.fen()

    if (before.isCheckmate()) return null
    if (cls === 'brillante') {
      return 'Sacrificio táctico preciso que mantiene o aumenta la iniciativa.'
    }
    if (cls === 'genial') {
      return 'Era la única jugada precisa para sostener o ganar la posición.'
    }
    if (cls === 'libro' || cls === 'mejor' || cls === 'excelente' || cls === 'buena' || cls === 'forzada') {
      return null
    }

    // 1. Permite un mate inmediato o forzado.
    if (scoreAfter?.mate !== undefined && scoreAfter.mate !== 0) {
      const rivalMates = (mover === 'w' && scoreAfter.mate < 0) || (mover === 'b' && scoreAfter.mate > 0)
      if (rivalMates) {
        const plies = Math.abs(scoreAfter.mate)
        return plies === 1
          ? 'Permite jaque mate en la siguiente jugada.'
          : `Permite una red de mate en ${plies} jugadas.`
      }
    }

    // 2. Deja una pieza propia colgada (sin defensa suficiente) que no estaba colgada antes.
    const hangingBefore = new Set(hangingPieces(beforeFen, mover).map((h) => h.square))
    const hangingAfter = hangingPieces(afterFen, mover)
      .filter((h) => !hangingBefore.has(h.square) || h.square === played.to)
      .sort((a, b) => b.loss - a.loss)
    if (hangingAfter.length > 0) {
      const top = hangingAfter[0]
      const piece = before.get(top.square)
      if (piece && PIECE_VALUE[piece.type] >= 3) {
        return `Deja ${PIECE_NAME[piece.type]} de ${top.square} sin defensa suficiente.`
      }
      if (piece && piece.type === 'p' && loss >= 10) {
        return `Entrega el peón de ${top.square} sin compensación.`
      }
    }

    // 3. Deja escapar una captura ganadora o jaque decisivo en la mejor jugada.
    if (bestUci && bestUci !== playedUci) {
      const alt = new Chess(beforeFen)
      const best = alt.move(uciParts(bestUci))
      if (best) {
        if (alt.isCheckmate()) {
          return `Pasa por alto jaque mate directo con ${figurine(best.san)}.`
        }
        if (best.captured && PIECE_VALUE[best.captured] >= 3 && !played.captured) {
          return `Deja escapar ${PIECE_NAME[best.captured]} de ${best.to}.`
        }
        if (best.san.includes('+') && !played.san.includes('+') && loss >= 12) {
          return `Pierde la iniciativa: ${figurine(best.san)} daba un jaque muy fuerte.`
        }
        if ((best.san === 'O-O' || best.san === 'O-O-O') && loss >= 10) {
          return 'Convenía enrocar para poner el rey a salvo.'
        }
      }
    }

    // 4. Comprobar si el rival gana un tenedor / ataque doble inmediato tras nuestra jugada.
    const rivalMoves = before.moves({ verbose: true })
    for (const rm of rivalMoves) {
      const probe = new Chess(afterFen)
      probe.move(rm)
      const attacked = hangingPieces(probe.fen(), mover).filter((h) => h.loss >= 3)
      if (attacked.length >= 2 && probe.turn() === mover) {
        return `Permite al rival crear una doble amenaza con ${figurine(rm.san)}.`
      }
    }

    // 5. Fallback claro según gravedad.
    const hangingRivalBefore = hangingPieces(beforeFen, rival).filter((h) => h.loss >= 3)
    if (hangingRivalBefore.length > 0 && !played.captured) {
      return `Había una pieza rival vulnerable en ${hangingRivalBefore[0].square}.`
    }

    if (loss >= 20) return 'Cede una ventaja decisiva al rival.'
    if (loss >= 10) return 'Debilita la posición y concede contrajuego claro.'
    return 'Pierde algo de actividad respecto a la jugada más precisa.'
  } catch {
    return null
  }
}

export interface OpeningStat {
  name: string
  games: number
  wins: number
  rate: number
  inRepertoire: boolean
}

export interface CoachReport {
  totalGames: number
  lossesByPhase: { opening: number; middlegame: number; endgame: number }
  weakestPhase: 'apertura' | 'mediojuego' | 'final' | null
  timeLosses: number
  bestOpening: OpeningStat | null
  worstOpening: OpeningStat | null
  repertoireStats: OpeningStat[]
  tip: string
  action?: { label: string; route: 'repaso' | 'jugadas'; param?: string }
}

/**
 * Construye un diagnóstico automático local a partir del historial de partidas del usuario.
 */
export function buildCoachReport(games: readonly SavedGame[], repertoire: readonly string[]): CoachReport {
  const played = games.filter((g) => g.mode !== 'imported' && g.mode !== 'calibration' && g.outcome)
  const repSet = new Set(repertoire)
  const lossesByPhase = { opening: 0, middlegame: 0, endgame: 0 }
  let timeLosses = 0

  const byOpening = new Map<string, { games: number; wins: number }>()
  for (const g of played) {
    const fullMoves = Math.ceil(g.moves.filter((m) => !isSpecialMove(m)).length / 2)
    if (g.outcome === 'loss') {
      if (fullMoves <= 12) lossesByPhase.opening++
      else if (fullMoves <= 28) lossesByPhase.middlegame++
      else lossesByPhase.endgame++
      if (g.reason.toLowerCase().includes('tiempo')) timeLosses++
    }
    if (g.opening) {
      const cur = byOpening.get(g.opening) ?? { games: 0, wins: 0 }
      cur.games++
      if (g.outcome === 'win') cur.wins++
      byOpening.set(g.opening, cur)
    }
  }

  const totalLosses = lossesByPhase.opening + lossesByPhase.middlegame + lossesByPhase.endgame
  let weakestPhase: CoachReport['weakestPhase'] = null
  if (totalLosses >= 2) {
    const entries: [CoachReport['weakestPhase'], number][] = [
      ['apertura', lossesByPhase.opening],
      ['mediojuego', lossesByPhase.middlegame],
      ['final', lossesByPhase.endgame],
    ]
    entries.sort((a, b) => b[1] - a[1])
    if (entries[0][1] > 0) weakestPhase = entries[0][0]
  }

  const openingStats: OpeningStat[] = [...byOpening.entries()].map(([name, s]) => ({
    name,
    games: s.games,
    wins: s.wins,
    rate: Math.round((s.wins / s.games) * 100),
    inRepertoire: repSet.has(name),
  }))

  const qualified = openingStats.filter((o) => o.games >= 2)
  // El corte del 50 % evita elogiar una apertura que solo pierde o mandar a reforzar una que funciona.
  const bestOpening = qualified.filter((o) => o.rate >= 50).sort((a, b) => b.rate - a.rate || b.games - a.games)[0] ?? null
  const worstOpening = qualified.filter((o) => o.rate < 50).sort((a, b) => a.rate - b.rate || b.games - a.games)[0] ?? null
  const repertoireStats = openingStats.filter((o) => o.inRepertoire).sort((a, b) => b.games - a.games)

  let tip = 'Juega unas cuantas partidas para que el entrenador detecte tus patrones.'
  let action: CoachReport['action']

  if (played.length >= 3) {
    if (timeLosses >= 2 && totalLosses > 0 && timeLosses / totalLosses >= 0.4) {
      tip = `El ${Math.round((timeLosses / totalLosses) * 100)} % de tus derrotas son por tiempo. Prueba un ritmo con incremento (3+2 o 15+10) o entrena visión rápida.`
      action = { label: 'Entrenar racha de 3 min', route: 'repaso', param: 'racha' }
    } else if (weakestPhase === 'final') {
      tip = 'Muchas de tus derrotas llegan en el final. Practicar mates y finales de peones te dará puntos fáciles.'
      action = { label: 'Practicar finales', route: 'jugadas', param: encodeURIComponent('final:mate-torre') }
    } else if (weakestPhase === 'apertura' && worstOpening) {
      tip = `Te cuesta arrancar con ${worstOpening.name} (${worstOpening.rate} % victorias). Repásala en la biblioteca.`
      action = { label: `Repasar ${worstOpening.name}`, route: 'jugadas', param: encodeURIComponent(worstOpening.name) }
    } else if (weakestPhase === 'mediojuego') {
      tip = 'Tus partidas se deciden en el mediojuego. Repasar tus errores tácticos es lo que más ELO te hará subir.'
      action = { label: 'Repasar errores', route: 'repaso' }
    } else if (bestOpening) {
      tip = `Vas muy sólido con ${bestOpening.name} (${bestOpening.rate} % victorias). Sigue ampliando tu repertorio.`
      action = { label: 'Ver aperturas', route: 'jugadas' }
    } else {
      tip = 'Buen ritmo general. Mantén el repaso diario para afianzar tu cálculo táctico.'
      action = { label: 'Repasar errores', route: 'repaso' }
    }
  }

  return {
    totalGames: played.length,
    lossesByPhase,
    weakestPhase,
    timeLosses,
    bestOpening,
    worstOpening,
    repertoireStats,
    tip,
    action,
  }
}
