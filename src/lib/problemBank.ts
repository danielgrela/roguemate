import { decodeOrder, decodeShard, type BankEntry } from './problemCodec.ts'
import { RECENT_PROBLEMS } from './problemRating.ts'

/** Lo que hay que saber del banco antes de descargar ninguno de sus trozos. */
export interface BankIndex {
  /** Dificultad con la que empieza cada trozo y, al final, una más que la máxima. Una misma dificultad no se reparte entre dos. */
  ratings: number[]
  sizes: number[]
  themes: string[]
  /** Puestos, de menor a mayor dificultad, entre los que se elige el puzle diario (el segundo, sin incluir). */
  daily: [from: number, to: number]
}

/** Banda equilibrada de dificultad para el puzle diario, que es el mismo para todos. */
export const DAILY_RATINGS = [900, 1750] as const

/** Desvíos sobre el nivel del jugador: alterna retos y respiros sin dejar de medirlo. */
const SPREAD = [0, -120, 80, -40, 160, -80, 40]

/** Cuánto puede alejarse un problema nuevo de la dificultad buscada antes de preferir repetir uno cercano. */
const REACH = 150

const NONE: ReadonlySet<string> = new Set()

/** Lo lanza una búsqueda cuando le falta un trozo: `find` lo descarga y repite la búsqueda. */
class Missing extends Error {
  readonly part: number
  constructor(part: number) {
    super(`falta el trozo ${part} del banco`)
    this.part = part
  }
}

/** Hash determinista (FNV-1a 32 bits) para elegir siempre el mismo problema en una fecha dada. */
function hashDate(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * El banco, repartido en trozos por dificultad que se descargan según hacen falta. Las búsquedas (`pick`, `daily`,
 * `byNumber`, `byId`) son funciones normales que se ejecutan a través de `find` o `now`, que se ocupan de los trozos.
 */
export class ProblemBank {
  private readonly index: BankIndex
  private readonly fetchPart: (part: number) => Promise<Uint8Array>
  private readonly shards: (BankEntry[] | undefined)[] = []
  private order?: ReturnType<typeof decodeOrder>
  private readonly loading = new Map<number, Promise<void>>()

  /** `fetchPart` trae un trozo o, con el número siguiente al último, el orden del banco. */
  constructor(index: BankIndex, fetchPart: (part: number) => Promise<Uint8Array>) {
    this.index = index
    this.fetchPart = fetchPart
  }

  /** Ejecuta una búsqueda y descarga lo que le falte. Falla si no se puede descargar. */
  async find<T>(search: () => T): Promise<T> {
    for (;;) {
      try {
        return search()
      } catch (e) {
        if (!(e instanceof Missing)) throw e
        await this.load(e.part)
      }
    }
  }

  /** Lo mismo sin esperar: solo da resultado si no hay nada que descargar. */
  now<T>(search: () => T): { value: T } | undefined {
    try {
      return { value: search() }
    } catch (e) {
      if (e instanceof Missing) return undefined
      throw e
    }
  }

  private load(part: number): Promise<void> {
    let task = this.loading.get(part)
    if (!task) {
      task = this.fetchPart(part).then((bytes) => {
        const { sizes, themes } = this.index
        if (part < sizes.length) this.shards[part] = decodeShard(bytes, sizes[part], themes)
        else this.order = decodeOrder(bytes, sizes.reduce((a, b) => a + b, 0))
      }).finally(() => this.loading.delete(part))
      this.loading.set(part, task)
    }
    return task
  }

  private shard(part: number): BankEntry[] {
    const shard = this.shards[part]
    if (!shard) throw new Missing(part)
    return shard
  }

  /** Los trozos, del más cercano al más lejano a una dificultad, y a cuánto queda como poco lo que contienen. */
  private around(rating: number): { part: number; gap: number }[] {
    const { ratings, sizes } = this.index
    return sizes
      .map((_, part) => ({ part, gap: Math.max(ratings[part] - rating, rating - (ratings[part + 1] - 1), 0) }))
      .sort((a, b) => a.gap - b.gap)
  }

  /**
   * El problema sin ver más cercano al nivel del jugador. Si los de su nivel se han acabado, repite el que lleva
   * más tiempo sin salir en vez de saltar a otra dificultad. No usa el azar a propósito: salir y volver a entrar
   * enseña el mismo, así que no se puede esquivar uno difícil. `turn` cuenta los problemas jugados, repetidos incluidos.
   * `skip` son los que no se pueden usar.
   */
  pick(rating: number, seen: readonly string[], turn = seen.length, skip = NONE): { entry: BankEntry; repeated: boolean } | undefined {
    const done = new Set(seen)
    const target = rating + SPREAD[turn % SPREAD.length]
    const gap = (e: BankEntry) => Math.abs(e.rating - target)
    const parts = this.around(target)
    const visited: BankEntry[][] = []
    let best: BankEntry | undefined
    let bestGap = Infinity
    let nearest = Infinity
    /** Recorre trozos hasta que ninguno de los que quedan puede tener nada a `reach()` o menos. */
    const visit = (reach: () => number) => {
      while (visited.length < parts.length && parts[visited.length].gap <= reach()) {
        const shard = this.shard(parts[visited.length].part)
        for (const e of shard) {
          const g = gap(e)
          if (g > bestGap || skip.has(e.id)) continue
          nearest = Math.min(nearest, g)
          // A igual distancia manda el orden del banco.
          if ((g < bestGap || (g === bestGap && e.order < best!.order)) && !done.has(e.id)) {
            best = e
            bestGap = g
          }
        }
        visited.push(shard)
      }
    }
    // Fuera de los extremos del banco siempre hay algo cerca; en ellos, lo cercano es lo que haya.
    visit(() => Math.min(bestGap, nearest + REACH))
    const limit = nearest + REACH
    if (best && bestGap <= limit) return { entry: best, repeated: false }
    const oldest = (ids: readonly string[], reach: number) => {
      const wanted = new Set(ids)
      const byId = new Map<string, BankEntry>()
      for (const shard of visited) for (const e of shard) if (wanted.has(e.id) && gap(e) <= reach && !skip.has(e.id)) byId.set(e.id, e)
      const id = ids.find((i) => byId.has(i))
      return id === undefined ? undefined : { entry: byId.get(id)!, repeated: true }
    }
    const again = oldest(seen.slice(0, -RECENT_PROBLEMS), limit)
    if (again) return again
    visit(() => bestGap)
    return best ? { entry: best, repeated: false } : oldest(seen, Infinity)
  }

  private orders() {
    if (!this.order) throw new Missing(this.index.sizes.length)
    return this.order
  }

  /** El problema que ocupa un puesto en el banco ordenado por dificultad. */
  private at(place: number): BankEntry {
    let part = 0
    let start = 0
    while (place >= start + this.index.sizes[part]) start += this.index.sizes[part++]
    return this.shard(part)[place - start]
  }

  /** Puzle del día: determinista por fecha (AAAA-MM-DD). `skip` son los que no se pueden usar. */
  daily(date: string, skip = NONE): BankEntry | undefined {
    const { order } = this.orders()
    const [from, to] = this.index.daily
    // De dificultad a orden original: el reparto por fechas se hace sobre la lista tal como está en el banco.
    const places = new Int32Array(order.length).fill(-1)
    for (let place = from; place < to; place++) places[order[place]] = place
    let pool = [...places.filter((place) => place >= 0)]
    while (pool.length) {
      const place = pool[hashDate(`DAILY-PUZZLE-${date}`) % pool.length]
      const entry = this.at(place)
      if (!skip.has(entry.id)) return entry
      pool = pool.filter((p) => p !== place)
    }
  }

  byNumber(number: number): BankEntry | undefined {
    const place = this.orders().number.indexOf(number)
    return place < 0 ? undefined : this.at(place)
  }

  /** `rating` orienta la búsqueda: el historial no guarda la dificultad, pero suele ser cercana al nivel del jugador. */
  byId(id: string, rating: number): BankEntry | undefined {
    // Lo ya descargado se mira antes: así un problema recién jugado no obliga a descargar otros trozos.
    for (const shard of this.shards) {
      const entry = shard?.find((e) => e.id === id)
      if (entry) return entry
    }
    for (const { part } of this.around(rating)) {
      const entry = this.shard(part).find((e) => e.id === id)
      if (entry) return entry
    }
  }
}
