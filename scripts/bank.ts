// Compila el banco de problemas de src/problems a trozos binarios pequeños, uno por tramo de dificultad, para que
// la app descargue solo el que necesita. Lo usan Vite (`problemBank`, en vite.config.ts) y los tests.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { DAILY_RATINGS, type BankIndex } from '../src/lib/problemBank.ts'
import { encodeOrder, encodeShard, type BankEntry } from '../src/lib/problemCodec.ts'
import { parseBank, resolveProblem, type ProblemEntry } from '../src/lib/problems.ts'

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'problems')
/** Problemas por trozo: unos 8 KB. Más pequeños serían muchas más peticiones al guardar el banco para usarlo sin conexión. */
const SHARD = 512

const isBankFile = (file: string) => /\.(txt|csv)$/.test(file)

/** Todos los problemas en su orden, que decide los empates y el puzle diario. Cualquier .txt o .csv de la carpeta entra. */
export function readBank(folder = FOLDER): { entries: ProblemEntry[]; warnings: string[] } {
  const byId = new Map<string, ProblemEntry>()
  const warnings: string[] = []
  for (const file of readdirSync(folder).filter(isBankFile).sort()) {
    const { entries, errors } = parseBank(readFileSync(join(folder, file), 'utf8'))
    for (const e of entries) byId.set(e.id, e)
    warnings.push(...errors.map((e) => `${file}: ${e}`))
  }
  return { entries: [...byId.values()], warnings }
}

export interface PackedBank {
  index: BankIndex
  /** Los trozos y, al final, el orden del banco. */
  parts: Uint8Array[]
  warnings: string[]
}

export function packBank(entries: readonly ProblemEntry[]): PackedBank {
  const warnings: string[] = []
  /** Los que admite `prepare`; los demás se avisan, sin dejar sin problemas a quien juega. */
  const keep = <E extends ProblemEntry>(list: readonly E[], prepare: (entry: E, i: number) => BankEntry) => list.flatMap((entry, i) => {
    try {
      return [prepare(entry, i)]
    } catch (e) {
      warnings.push(`${entry.fen}: ${e instanceof Error ? e.message : e}`)
      return []
    }
  })
  const themes = [...new Set(entries.map((e) => e.theme).filter((t) => t !== undefined))]
  const usable = keep(entries, (entry, order) => ({
    ...entry,
    // Los de Lichess ya vienen en UCI; los demás admiten notación normal y hay que traducirlos.
    solution: entry.rivalFirst ? entry.solution : resolveProblem(entry).moves.join(' '),
    order,
  }))
  try {
    return { ...pack(usable, themes), warnings }
  } catch {
    // Probarlos de uno en uno es lento: solo se hace si alguno falla.
    const fine = keep(usable, (entry) => {
      encodeShard([entry], themes)
      return entry
    })
    return { ...pack(fine, themes), warnings }
  }
}

function pack(usable: readonly BankEntry[], themes: string[]): Omit<PackedBank, 'warnings'> {
  // El orden se renumera para que no queden huecos si alguno se ha descartado.
  const sorted = usable.map((e, order) => ({ ...e, order })).sort((a, b) => a.rating - b.rating || a.order - b.order)
  const shards: BankEntry[][] = []
  for (const entry of sorted) {
    const shard = shards.at(-1)
    if (!shard || (shard.length >= SHARD && shard.at(-1)!.rating !== entry.rating)) shards.push([entry])
    else shard.push(entry)
  }
  const below = (rating: number) => sorted.filter((e) => e.rating < rating).length
  const daily: BankIndex['daily'] = [below(DAILY_RATINGS[0]), below(DAILY_RATINGS[1] + 1)]
  return {
    index: {
      ratings: [...shards.map((s) => s[0].rating), (sorted.at(-1)?.rating ?? 0) + 1],
      sizes: shards.map((s) => s.length),
      themes,
      daily: daily[0] < daily[1] ? daily : [0, sorted.length],
    },
    parts: [...shards.map((s) => encodeShard(s, themes)), encodeOrder(sorted)],
  }
}

const VIRTUAL = 'virtual:problems'

/** Sirve el banco compilado como `virtual:problems` y cada trozo como un archivo aparte. */
export function problemBank(): Plugin {
  let packed: { index: BankIndex; files: Map<string, Uint8Array> } | undefined
  let folder = ''
  const pack = () => {
    if (packed) return packed
    const { entries, warnings } = readBank()
    const { index, parts, warnings: unusable } = packBank(entries)
    for (const text of [...warnings, ...unusable]) console.warn(`Problema con errores: ${text}`)
    // El nombre sale del contenido: al cambiar el banco solo se vuelven a descargar los trozos distintos.
    const name = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex').slice(0, 8)
    return (packed = { index, files: new Map(parts.map((bytes) => [name(bytes), bytes])) })
  }
  return {
    name: 'problem-bank',
    configResolved(config) {
      folder = `${config.build.assetsDir}/problems/`
    },
    resolveId: (id) => (id === VIRTUAL ? `\0${VIRTUAL}` : undefined),
    load(id) {
      if (id !== `\0${VIRTUAL}`) return
      const { index, files } = pack()
      if (this.environment.mode === 'build') {
        for (const [name, source] of files) this.emitFile({ type: 'asset', fileName: `${folder}${name}.bin`, source })
      }
      return `export const folder = ${JSON.stringify(folder)}\nexport const names = '${[...files.keys()].join('')}'\nexport const index = ${JSON.stringify(index)}`
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? ''
        const bytes = path.endsWith(`/${folder}${basename(path)}`) && pack().files.get(basename(path, '.bin'))
        if (!bytes) return next()
        res.setHeader('Content-Type', 'application/octet-stream')
        res.end(bytes)
      })
      server.watcher.on('all', (_, file) => {
        if (dirname(resolve(file)) !== FOLDER || !isBankFile(file)) return
        packed = undefined
        const module = server.moduleGraph.getModuleById(`\0${VIRTUAL}`)
        if (module) server.moduleGraph.invalidateModule(module)
        server.ws.send({ type: 'full-reload' })
      })
    },
  }
}
