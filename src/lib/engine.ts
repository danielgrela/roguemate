import { Engine, type Analysis, type Transport } from './uci.ts'

function workerTransport(): Transport {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish.js`)
  return {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (cb) => worker.addEventListener('message', (e) => typeof e.data === 'string' && cb(e.data)),
    onError: (cb) =>
      worker.addEventListener('error', () => cb(new Error('No se ha podido cargar el motor de ajedrez. Recarga la página.'))),
  }
}

const sharedCache = new Map<string, Analysis>()
let analystEngine: Engine | undefined
let botEngine: Engine | undefined

// Dos instancias que comparten caché de evaluaciones: el analista evalúa mientras el rival piensa,
// y la limitación de fuerza del rival no contamina las evaluaciones.
export const analyst = () => (analystEngine ??= new Engine(workerTransport(), sharedCache))
export const botPlayer = () => (botEngine ??= new Engine(workerTransport(), sharedCache))

/** Reutiliza ambos workers ya existentes para acelerar el análisis post-partida ~2× sin duplicar memoria. */
export const reviewWorkers = (): Engine[] => [analyst(), botPlayer()]

export const LIVE_SEARCH = { depth: 14, movetime: 700, multipv: 2 } as const
