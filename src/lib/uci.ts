import { Chess } from 'chess.js'

/** Puntuación desde el punto de vista del bando que mueve en la posición analizada. */
export interface Score {
  cp?: number
  mate?: number
}
export interface Line extends Score {
  pv: string[]
}
export interface Analysis {
  fen: string
  depth: number
  lines: Line[]
}
export interface SearchOptions {
  depth?: number
  movetime?: number
  multipv?: number
  /** Si se indica, Stockfish limita su propia fuerza a este ELO (1320–3190). */
  uciElo?: number
  /** Únicas jugadas que se consideran en la raíz; el resto, como si no existieran. */
  searchmoves?: string[]
}

/** Transporte mínimo: un Worker en el navegador, el paquete npm en Node. */
export interface Transport {
  send(cmd: string): void
  onLine(cb: (line: string) => void): void
  onError(cb: (error: Error) => void): void
}

const INFO_RE = / depth (\d+).*? score (cp|mate) (-?\d+).*? pv (.+)$/
const MULTIPV_RE = / multipv (\d+)/

export function parseInfo(line: string): (Line & { multipv: number; depth: number }) | null {
  // Las cotas (upperbound/lowerbound) son puntuaciones provisionales de la ventana de aspiración.
  if (!line.startsWith('info ') || line.includes('bound')) return null
  const m = INFO_RE.exec(line)
  if (!m) return null
  const multipv = Number(MULTIPV_RE.exec(line)?.[1] ?? 1)
  return { depth: Number(m[1]), multipv, [m[2]]: Number(m[3]), pv: m[4].trim().split(' ') }
}

export function terminalAnalysis(fen: string): Analysis | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) return { fen, depth: 0, lines: [{ mate: 0, pv: [] }] }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { fen, depth: 0, lines: [{ cp: 0, pv: [] }] }
  return null
}

export class Engine {
  private queue: Promise<unknown> = Promise.resolve()
  private listener: ((line: string) => void) | null = null
  private fail: ((e: Error) => void) | null = null
  private error: Error | null = null
  private cache: Map<string, Analysis>
  private options = new Map<string, string>()
  private transport: Transport

  constructor(transport: Transport, sharedCache?: Map<string, Analysis>) {
    this.transport = transport
    this.cache = sharedCache ?? new Map()
    transport.onLine((l) => this.listener?.(l))
    transport.onError((e) => {
      this.error = e
      this.fail?.(e)
    })
    this.enqueue(async () => {
      await this.exchange('uci', (l) => l === 'uciok')
      this.setOption('Hash', '16')
    }).catch(() => {})
  }

  analyze(fen: string, opts: SearchOptions, signal?: AbortSignal): Promise<Analysis> {
    if (signal?.aborted) {
      return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    const key = `${fen}|${opts.depth}|${opts.movetime}|${opts.multipv}|${opts.searchmoves?.join(' ') ?? ''}`
    // Con fuerza limitada el motor elige al azar: cachear lo volvería repetitivo.
    const cacheable = opts.uciElo === undefined
    if (cacheable) {
      const hit = this.cache.get(key)
      if (hit) return Promise.resolve(hit)
    }
    const terminal = terminalAnalysis(fen)
    if (terminal) {
      if (cacheable) this.remember(key, terminal)
      return Promise.resolve(terminal)
    }
    return this.enqueue(async () => {
      const hit = cacheable && this.cache.get(key)
      if (hit) return hit
      signal?.throwIfAborted()
      const result = await this.search(fen, opts, signal)
      signal?.throwIfAborted()
      if (cacheable) this.remember(key, result)
      return result
    })
  }

  private remember(key: string, result: Analysis) {
    if (this.cache.size >= 1500) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    this.cache.set(key, result)
  }

  private async search(fen: string, opts: SearchOptions, signal?: AbortSignal): Promise<Analysis> {
    this.setOption('MultiPV', String(opts.multipv ?? 1))
    this.setOption('UCI_LimitStrength', String(opts.uciElo !== undefined))
    if (opts.uciElo !== undefined) this.setOption('UCI_Elo', String(opts.uciElo))
    this.transport.send(`position fen ${fen}`)

    const go = ['go']
    if (opts.depth) go.push('depth', String(opts.depth))
    if (opts.movetime) go.push('movetime', String(opts.movetime))

    // Va al final: UCI toma como jugada todo lo que siga a `searchmoves`.
    if (opts.searchmoves?.length) go.push('searchmoves', ...opts.searchmoves)

    const lines: Line[] = []
    let depth = 0
    const stop = () => this.transport.send('stop')
    signal?.addEventListener('abort', stop)
    try {
      const last = await this.exchange(go.join(' '), (l) => {
        const info = parseInfo(l)
        if (info) {
          depth = info.depth
          lines[info.multipv - 1] = { cp: info.cp, mate: info.mate, pv: info.pv }
        }
        return l.startsWith('bestmove')
      })
      const best = last.split(' ')[1]
      // Con UCI_LimitStrength la jugada elegida puede no coincidir con la línea principal.
      if (opts.uciElo !== undefined || !lines.length) return { fen, depth, lines: [{ ...lines[0], pv: [best] }] }
      return { fen, depth, lines: lines.filter(Boolean) }
    } finally {
      signal?.removeEventListener('abort', stop)
    }
  }

  private setOption(name: string, value: string) {
    if (this.options.get(name) === value) return
    this.options.set(name, value)
    this.transport.send(`setoption name ${name} value ${value}`)
  }

  private exchange(cmd: string, until: (line: string) => boolean): Promise<string> {
    if (this.error) return Promise.reject(this.error)
    return new Promise((resolve, reject) => {
      this.fail = reject
      this.listener = (line) => {
        if (!until(line)) return
        this.listener = null
        this.fail = null
        resolve(line)
      }
      this.transport.send(cmd)
    })
  }

  /** UCI es secuencial: una búsqueda no puede empezar hasta que la anterior da su bestmove. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => {})
    return run
  }
}
