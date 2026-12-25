import { createRequire } from 'node:module'
import type { Transport } from '../src/lib/uci.ts'

/** Stockfish dentro de Node, para los scripts que analizan sin navegador. */
export function nodeTransport(): Transport {
  const createStockfish = createRequire(import.meta.url)('stockfish') as (
    engine: string,
    cb: (line: string) => void,
  ) => { processCommand(cmd: string): void }
  let onLine: (line: string) => void = () => {}
  const pending: string[] = []
  let ready = false
  const sf = createStockfish('lite-single', (line) => onLine(line))
  setTimeout(() => {
    ready = true
    pending.forEach((c) => sf.processCommand(c))
  }, 1500)
  return {
    send: (cmd) => (ready ? sf.processCommand(cmd) : void pending.push(cmd)),
    onLine: (cb) => (onLine = cb),
    onError: () => {},
  }
}
