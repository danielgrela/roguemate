// Selecciona 601 problemas sin mate de la base de Lichess y genera src/problems/lichess.csv.
//   node scripts/lichess.ts <lichess_db_puzzle.csv.zst>
//   node scripts/lichess.ts <archivo> --factor 2              genera el doble de candidatos para revisar con Stockfish
//   node scripts/lichess.ts <archivo> --excluir rechazo.txt   salta posiciones ya descartadas
//   node scripts/lichess.ts --recortar [avisos.txt]           quita los avisos de lichess.csv y recorta a los cupos
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createZstdDecompress } from 'node:zlib'
import { parseBank, resolveProblem } from '../src/lib/problems.ts'

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'problems')
const OUTPUT = join(FOLDER, 'lichess.csv')
const SEED = 20260401

/** Mismo mapa que LICHESS_THEMES en src/lib/problems.ts, que no se exporta. */
const THEME_TAGS: Record<string, string> = {
  fork: 'Ataque doble',
  pin: 'Clavada',
  skewer: 'Enfilada',
  discoveredAttack: 'Ataque a la descubierta',
  doubleCheck: 'Jaque doble',
  sacrifice: 'Sacrificio',
  promotion: 'Coronación',
  hangingPiece: 'Pieza colgada',
  trappedPiece: 'Pieza atrapada',
  deflection: 'Desviación',
  attraction: 'Atracción',
  interference: 'Interferencia',
  capturingDefender: 'Eliminar al defensor',
  intermezzo: 'Jugada intermedia',
  zugzwang: 'Zugzwang',
  quietMove: 'Jugada tranquila',
}

const GAIN_MATERIAL = 'Ganar material'

const THEME_QUOTAS: Record<string, number> = {
  'Ataque doble': 70,
  'Pieza colgada': 36,
  'Ganar material': 40,
  'Clavada': 50,
  'Enfilada': 45,
  'Ataque a la descubierta': 45,
  'Jaque doble': 25,
  'Sacrificio': 40,
  'Coronación': 40,
  'Pieza atrapada': 45,
  'Desviación': 40,
  'Atracción': 25,
  'Interferencia': 10,
  'Eliminar al defensor': 30,
  'Jugada intermedia': 20,
  'Zugzwang': 15,
  'Jugada tranquila': 25,
}

const BUCKETS = [
  { label: '< 900', min: 0, max: 899, quota: 60 },
  { label: '900-1199', min: 900, max: 1199, quota: 100 },
  { label: '1200-1499', min: 1200, max: 1499, quota: 130 },
  { label: '1500-1799', min: 1500, max: 1799, quota: 130 },
  { label: '1800-2099', min: 1800, max: 2099, quota: 100 },
  { label: '2100-2399', min: 2100, max: 2399, quota: 55 },
  { label: '2400+', min: 2400, max: Infinity, quota: 26 },
] as const

interface Candidate {
  line: string
  id: string
  fen: string
  game: string
  theme: string
  tier: 0 | 1
  bucket: number
  color: 'w' | 'b'
  phase: 'middlegame' | 'endgame'
  rating: number
}

interface Reservoir {
  items: Candidate[]
  seen: number
}

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const problemId = (fen: string) => fen.split(' ').slice(0, 2).join(' ')
const normalizeGame = (url: string) => url.split('#')[0].replace(/\/black$/, '')
const bucketOf = (rating: number) => BUCKETS.findIndex((b) => rating >= b.min && rating <= b.max)

function existingBankIds(): Set<string> {
  const ids = new Set<string>()
  for (const file of readdirSync(FOLDER)) {
    if (!/\.(txt|csv)$/.test(file) || file === 'lichess.csv') continue
    for (const entry of parseBank(readFileSync(join(FOLDER, file), 'utf8')).entries) ids.add(entry.id)
  }
  return ids
}

function loadExcludedIds(paths: string[]): Set<string> {
  const ids = new Set<string>()
  for (const path of paths) {
    if (!existsSync(path)) continue
    for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const fen = raw.match(/([1-8pnbrqkPNBRQK/]+ [wb] [KQkq-]+ [a-h1-8-]+ \d+ \d+)/)
      if (fen) ids.add(problemId(fen[1]))
      else {
        const line = raw.trim()
        if (line && !line.startsWith('#')) ids.add(problemId(line))
      }
    }
  }
  return ids
}

function parseCandidate(line: string, knownIds: Set<string>, verifyGainMaterial: boolean): Candidate | null {
  if (!line || line.startsWith('PuzzleId,')) return null
  const cols = line.split(',')
  if (cols.length < 9) return null
  const fen = cols[1]
  const moves = cols[2].split(' ')
  if (moves.length < 4 || moves.length % 2 !== 0) return null
  const rating = Number(cols[3])
  const rd = Number(cols[4])
  const popularity = Number(cols[5])
  const nbPlays = Number(cols[6])
  if (rd > 90 || popularity < 90 || nbPlays < 1000) return null

  const id = problemId(fen)
  if (knownIds.has(id)) return null

  const tags = cols[7] ? cols[7].split(' ') : []
  // Excluir cualquier etiqueta de mate o de igualdad antes de clasificar el tema.
  if (tags.some((t) => /mate/i.test(t) || t === 'equality')) return null

  const matched = tags.filter((t) => t in THEME_TAGS)
  let theme: string
  let tier: 0 | 1
  if (matched.length === 1) {
    theme = THEME_TAGS[matched[0]]
    tier = 0
  } else if (matched.length > 1) {
    // parseBank elige la primera etiqueta de LICHESS_THEMES presente en la línea.
    theme = THEME_TAGS[matched[0]]
    tier = 1
  } else {
    theme = GAIN_MATERIAL
    tier = 0
  }

  if (theme === GAIN_MATERIAL && verifyGainMaterial) {
    const parsed = parseBank(line).entries[0]
    if (!parsed) return null
    try {
      const resolved = resolveProblem(parsed)
      if (resolved.mateIn !== 0 || resolved.theme !== GAIN_MATERIAL) return null
    } catch {
      return null
    }
  }

  const bucket = bucketOf(rating)
  if (bucket < 0) return null
  // En Lichess la primera jugada es del rival, así que quien resuelve lleva el color contrario al turno del FEN.
  const color = fen.split(' ')[1] === 'w' ? 'b' : 'w'
  const phase = tags.includes('endgame') ? 'endgame' : 'middlegame'
  return { line, id, fen, game: normalizeGame(cols[8]), theme, tier, bucket, color, phase, rating }
}

function validateCandidate(c: Candidate): boolean {
  const parsed = parseBank(c.line).entries[0]
  if (!parsed) return false
  try {
    const resolved = resolveProblem(parsed)
    return resolved.mateIn === 0 && resolved.theme === c.theme
  } catch {
    return false
  }
}

function selectBalanced(
  pools: Map<string, Candidate[]>,
  quotas: Record<string, number>,
  factor: number,
  rng: () => number,
  initial: Candidate[] = [],
): Candidate[] {
  const bucketRem = BUCKETS.map((b) => Math.round(b.quota * factor))
  const usedIds = new Set<string>(initial.map((c) => c.id))
  const usedGames = new Set<string>(initial.map((c) => c.game))
  for (const c of initial) bucketRem[c.bucket]--
  const selected: Candidate[] = []

  // Barajamos cada cubo con la semilla fija para que el orden no dependa de la posición en el CSV.
  const byTheme = new Map<string, Candidate[]>()
  for (const [theme, list] of pools) {
    const copy = [...list]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
    byTheme.set(theme, copy)
  }

  // Empezamos por los temas con menos candidatos disponibles: así no se quedan sin rango de dificultad.
  const themes = Object.keys(quotas)
    .filter((t) => quotas[t] > 0)
    .sort((a, b) => {
      const ca = (byTheme.get(a)?.filter((x) => x.tier === 0).length ?? 0) / quotas[a]
      const cb = (byTheme.get(b)?.filter((x) => x.tier === 0).length ?? 0) / quotas[b]
      return ca - cb
    })

  for (const theme of themes) {
    const want = Math.round(quotas[theme] * factor)
    const pool = byTheme.get(theme) ?? []
    const colorCount = { w: 0, b: 0 }
    const phaseCount = { middlegame: 0, endgame: 0 }
    const themeBucketCount = BUCKETS.map(() => 0)
    let picked = 0

    for (const tier of [0, 1] as const) {
      if (picked >= want) break
      const tierPool = pool.filter((c) => c.tier === tier)
      while (picked < want) {
        let bestIdx = -1
        let bestScore = -Infinity
        for (let i = 0; i < tierPool.length; i++) {
          const c = tierPool[i]
          if (usedIds.has(c.id) || usedGames.has(c.game)) continue
          const bNeed = bucketRem[c.bucket] > 0 ? 10 + (bucketRem[c.bucket] / (BUCKETS[c.bucket].quota * factor)) * 10 : -5 + bucketRem[c.bucket] * 0.05
          const bSpread = -themeBucketCount[c.bucket] * 0.6
          const cBalance = -(colorCount[c.color] - colorCount[c.color === 'w' ? 'b' : 'w']) * 1.2
          const pBalance = -(phaseCount[c.phase] - phaseCount[c.phase === 'endgame' ? 'middlegame' : 'endgame']) * 0.8
          const score = bNeed + bSpread + cBalance + pBalance
          if (score > bestScore) {
            bestScore = score
            bestIdx = i
          }
        }
        if (bestIdx < 0) break
        const [cand] = tierPool.splice(bestIdx, 1)
        if (!validateCandidate(cand)) continue
        usedIds.add(cand.id)
        usedGames.add(cand.game)
        bucketRem[cand.bucket]--
        colorCount[cand.color]++
        phaseCount[cand.phase]++
        themeBucketCount[cand.bucket]++
        selected.push(cand)
        picked++
      }
    }
  }

  return selected
}

function printSummary(selected: Candidate[], quotas: Record<string, number>, factor: number) {
  console.log(`\nSeleccionados: ${selected.length}`)
  console.log('\nPor tema:')
  for (const [theme, base] of Object.entries(quotas)) {
    const want = Math.round(base * factor)
    const items = selected.filter((c) => c.theme === theme)
    const multi = items.filter((c) => c.tier === 1).length
    const w = items.filter((c) => c.color === 'w').length
    const end = items.filter((c) => c.phase === 'endgame').length
    const flag = items.length < want ? ` (FALTAN ${want - items.length})` : ''
    console.log(`  ${theme.padEnd(25)} ${String(items.length).padStart(3)}/${String(want).padEnd(3)}  blancas:${w}  final:${end}${multi ? `  multi:${multi}` : ''}${flag}`)
  }
  console.log('\nPor dificultad:')
  BUCKETS.forEach((b, i) => {
    const want = Math.round(b.quota * factor)
    const count = selected.filter((c) => c.bucket === i).length
    console.log(`  ${b.label.padEnd(10)} ${String(count).padStart(3)}/${want}`)
  })
}

async function streamReservoirs(filePath: string, knownIds: Set<string>, capPerStratum: number, rng: () => number): Promise<Map<string, Candidate[]>> {
  const reservoirs = new Map<string, Reservoir>()
  const stream = filePath.endsWith('.zst')
    ? createReadStream(filePath).pipe(createZstdDecompress())
    : createReadStream(filePath)
  const rl = createInterface({ input: stream, crlfDelay: Infinity })

  let lines = 0
  for await (const raw of rl) {
    lines++
    const cand = parseCandidate(raw, knownIds, false)
    if (!cand) continue
    // Para «Ganar material» verificamos con resolveProblem antes de admitirlo en el depósito.
    if (cand.theme === GAIN_MATERIAL) {
      const key = `${cand.theme}|${cand.tier}|${cand.bucket}|${cand.color}|${cand.phase}`
      let res = reservoirs.get(key)
      if (!res) {
        res = { items: [], seen: 0 }
        reservoirs.set(key, res)
      }
      // Si el depósito ya tiene suficientes muestras sobradas, aplicamos muestreo antes de llamar a chess.js.
      if (res.items.length >= capPerStratum) {
        res.seen++
        const j = Math.floor(rng() * res.seen)
        if (j < capPerStratum && validateCandidate(cand)) res.items[j] = cand
      } else if (validateCandidate(cand)) {
        res.seen++
        res.items.push(cand)
      }
      continue
    }

    const key = `${cand.theme}|${cand.tier}|${cand.bucket}|${cand.color}|${cand.phase}`
    let res = reservoirs.get(key)
    if (!res) {
      res = { items: [], seen: 0 }
      reservoirs.set(key, res)
    }
    res.seen++
    if (res.items.length < capPerStratum) {
      res.items.push(cand)
    } else {
      const j = Math.floor(rng() * res.seen)
      if (j < capPerStratum) res.items[j] = cand
    }
  }

  console.log(`Leídas ${lines.toLocaleString('es-ES')} líneas de ${filePath}`)
  const byTheme = new Map<string, Candidate[]>()
  for (const res of reservoirs.values()) {
    for (const c of res.items) {
      const list = byTheme.get(c.theme) ?? []
      list.push(c)
      byTheme.set(c.theme, list)
    }
  }
  return byTheme
}

function parseArgs(argv: string[]) {
  let input: string | undefined
  let factor = 1
  let trim = false
  let seed = SEED
  const exclude: string[] = []
  let keepExisting = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--factor') factor = Number(argv[++i])
    else if (arg === '--excluir') exclude.push(argv[++i])
    else if (arg === '--semilla') seed = Number(argv[++i])
    else if (arg === '--recortar') {
      trim = true
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) exclude.push(argv[++i])
    } else if (arg === '--mantener') keepExisting = true
    else if (!arg.startsWith('--')) input = arg
  }
  return { input, factor, trim, seed, exclude, keepExisting }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const rng = mulberry32(args.seed)
  const excluded = loadExcludedIds(args.exclude)
  const bankIds = existingBankIds()

  if (args.trim) {
    if (!existsSync(OUTPUT)) throw new Error(`No existe ${OUTPUT}`)
    const known = new Set([...bankIds, ...excluded])
    const pools = new Map<string, Candidate[]>()
    for (const raw of readFileSync(OUTPUT, 'utf8').split(/\r?\n/)) {
      const cand = parseCandidate(raw.trim(), known, true)
      if (!cand) continue
      const list = pools.get(cand.theme) ?? []
      list.push(cand)
      pools.set(cand.theme, list)
    }
    const selected = selectBalanced(pools, THEME_QUOTAS, args.factor, rng)
    writeFileSync(OUTPUT, `${selected.map((c) => c.line).join('\n')}\n`)
    printSummary(selected, THEME_QUOTAS, args.factor)
    return
  }

  if (!args.input) {
    console.error('Uso: node scripts/lichess.ts <lichess_db_puzzle.csv.zst> [--factor 2] [--excluir avisos.txt]')
    process.exit(1)
  }

  const kept: Candidate[] = []
  const remainingQuotas: Record<string, number> = { ...THEME_QUOTAS }
  const known = new Set([...bankIds, ...excluded])

  if (args.keepExisting && existsSync(OUTPUT)) {
    for (const raw of readFileSync(OUTPUT, 'utf8').split(/\r?\n/)) {
      const cand = parseCandidate(raw.trim(), known, true)
      if (!cand) continue
      kept.push(cand)
      known.add(cand.id)
    }
    for (const theme of Object.keys(remainingQuotas)) {
      const have = kept.filter((c) => c.theme === theme).length
      remainingQuotas[theme] = Math.max(0, remainingQuotas[theme] - have)
    }
  }

  const capPerStratum = Math.max(40, Math.ceil(35 * args.factor))
  const pools = await streamReservoirs(args.input, known, capPerStratum, rng)
  const added = selectBalanced(pools, remainingQuotas, args.factor, rng, kept)
  const all = [...kept, ...added]
  writeFileSync(OUTPUT, `${all.map((c) => c.line).join('\n')}\n`)
  printSummary(all, THEME_QUOTAS, args.keepExisting ? 1 : args.factor)
}

await main()
