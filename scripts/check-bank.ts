// Resuelve con chess.js todas las jugadas de todo el banco, repartidas entre los núcleos del equipo.
//   npm run test:bank
// `npm test` solo hace esto con una muestra: entero son cientos de miles de jugadas.
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { resolveProblem } from '../src/lib/problems.ts'
import { readBank } from './bank.ts'

const { entries, warnings } = readBank()

if (isMainThread) {
  const workers = availableParallelism()
  const results = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<string[]>((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: { i, workers } }).on('message', resolve).on('error', reject)
  })))
  const errors = [...warnings, ...results.flat()]
  for (const e of errors) console.error(e)
  console.log(`${entries.length} problemas revisados, ${errors.length} con errores`)
  if (errors.length || !entries.length) process.exitCode = 1
} else {
  const { i, workers } = workerData as { i: number; workers: number }
  const errors: string[] = []
  for (let at = i; at < entries.length; at += workers) {
    try {
      resolveProblem(entries[at])
    } catch (e) {
      errors.push(`${entries[at].fen}: ${e instanceof Error ? e.message : e}`)
    }
  }
  parentPort!.postMessage(errors)
}
