// Glicko-1 (http://www.glicko.net/glicko/glicko.pdf): cada resultado mueve el nivel según lo sorprendente que sea,
// lo seguro que se esté del nivel del jugador y lo fiable que sea la dificultad del problema.

export interface Skill {
  rating: number
  /** Desviación: con un 95 % de confianza, el nivel real está a menos de dos desviaciones. */
  deviation: number
  /** Cuándo se midió por última vez. */
  date?: number
}

/** Se empieza con el nivel de las partidas, que orienta pero no mide lo mismo. */
export const START_DEVIATION = 120
/** Por debajo, el nivel casi dejaría de moverse y no seguiría a quien mejora. */
const MIN_DEVIATION = 52
const MIN_RATING = 100
/** Los últimos vistos no se repiten ni puntúan: la solución aún se recuerda. */
export const RECENT_PROBLEMS = 10
const DAY = 24 * 60 * 60 * 1000
/** Medio año sin jugar devuelve la duda del principio. */
const DOUBT_PER_DAY = (START_DEVIATION ** 2 - MIN_DEVIATION ** 2) / 180
const Q = Math.LN10 / 400

export function rateProblem(player: Skill, problem: { rating: number; deviation: number }, solved: boolean, now = Date.now()): Skill {
  const daysAway = player.date ? Math.max(0, Math.floor((now - player.date) / DAY)) : 0
  const variance = Math.min(START_DEVIATION ** 2, player.deviation ** 2 + DOUBT_PER_DAY * daysAway)
  const trust = 1 / Math.sqrt(1 + (3 * Q ** 2 * problem.deviation ** 2) / Math.PI ** 2)
  const expected = 1 / (1 + 10 ** ((-trust * (player.rating - problem.rating)) / 400))
  const next = 1 / (1 / variance + Q ** 2 * trust ** 2 * expected * (1 - expected))
  const change = Q * next * trust * ((solved ? 1 : 0) - expected)
  // Al redondear, un acierto o un fallo muy previsible se quedaría en cero.
  const step = solved ? Math.max(1, Math.round(change)) : Math.min(-1, Math.round(change))
  return {
    rating: Math.max(MIN_RATING, player.rating + step),
    deviation: Math.max(MIN_DEVIATION, Math.sqrt(next)),
    date: now,
  }
}
