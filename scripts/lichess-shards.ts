// Extrae y construye fragmentos (shards) de puzzles de Lichess por banda de ELO en src/problems/.
//
// Uso:
//   node scripts/lichess-shards.ts --extract <lichess_db_puzzle.csv.zst> <dir-candidatos>
//   node scripts/lichess-shards.ts --build <banda> <dir-candidatos> [--target N]
//   node scripts/lichess-shards.ts --stats
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createZstdDecompress } from 'node:zlib'
import { parseBank, resolveProblem } from '../src/lib/problems.ts'

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'problems')
const SEED = 20261225

export interface BandSpec {
  slug: string
  min: number
  max: number
  target: number
  minPop: number
  minPlays: number
}

export const BANDS: readonly BandSpec[] = [
  { slug: '0400-0599', min: 0, max: 599, target: 2500, minPop: 85, minPlays: 250 },
  { slug: '0600-0699', min: 600, max: 699, target: 2500, minPop: 85, minPlays: 250 },
  { slug: '0700-0799', min: 700, max: 799, target: 3500, minPop: 88, minPlays: 500 },
  { slug: '0800-0899', min: 800, max: 899, target: 4200, minPop: 90, minPlays: 800 },
  { slug: '0900-0999', min: 900, max: 999, target: 4800, minPop: 90, minPlays: 1000 },
  { slug: '1000-1099', min: 1000, max: 1099, target: 5400, minPop: 90, minPlays: 1000 },
  { slug: '1100-1199', min: 1100, max: 1199, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1200-1299', min: 1200, max: 1299, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1300-1399', min: 1300, max: 1399, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1400-1499', min: 1400, max: 1499, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1500-1599', min: 1500, max: 1599, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1600-1699', min: 1600, max: 1699, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1700-1799', min: 1700, max: 1799, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1800-1899', min: 1800, max: 1899, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '1900-1999', min: 1900, max: 1999, target: 5600, minPop: 90, minPlays: 1000 },
  { slug: '2000-2099', min: 2000, max: 2099, target: 5200, minPop: 90, minPlays: 1000 },
  { slug: '2100-2199', min: 2100, max: 2199, target: 4800, minPop: 90, minPlays: 1000 },
  { slug: '2200-2299', min: 2200, max: 2299, target: 4400, minPop: 90, minPlays: 800 },
  { slug: '2300-2399', min: 2300, max: 2399, target: 3800, minPop: 88, minPlays: 600 },
  { slug: '2400-2499', min: 2400, max: 2499, target: 3200, minPop: 88, minPlays: 500 },
  { slug: '2500-2599', min: 2500, max: 2599, target: 2500, minPop: 85, minPlays: 350 },
  { slug: '2600-2799', min: 2600, max: 2799, target: 2000, minPop: 82, minPlays: 200 },
  { slug: '2800-plus', min: 2800, max: Infinity, target: 1200, minPop: 78, minPlays: 100 },
]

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

/** Pesos relativos de categorías dentro de cada banda de ELO. */
const CATEGORY_WEIGHTS: Record<string, number> = {
  mateIn1: 7,
  mateIn2: 11,
  mateIn3: 7,
  mateIn4Plus: 4,
  'Ataque doble': 9,
  'Clavada': 7,
  'Enfilada': 5,
  'Ataque a la descubierta': 6,
  'Jaque doble': 3,
  'Sacrificio': 6,
  'Coronación': 6,
  'Pieza colgada': 4,
  'Pieza atrapada': 5,
  'Desviación': 5,
  'Atracción': 3,
  'Interferencia': 2,
  'Eliminar al defensor': 4,
  'Jugada intermedia': 3,
  'Zugzwang': 2,
  'Jugada tranquila': 4,
  endgameOther: 5,
  gainMaterial: 5,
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
const normalizeGame = (url: string) => (url ? url.split('#')[0].replace(/\/black$/, '') : '')

function classifyCategory(tags: string[]): string {
  if (tags.includes('mateIn1')) return 'mateIn1'
  if (tags.includes('mateIn2')) return 'mateIn2'
  if (tags.includes('mateIn3')) return 'mateIn3'
  if (tags.some((t) => t === 'mateIn4' || t === 'mateIn5' || t === 'mate')) return 'mateIn4Plus'
  for (const t of tags) {
    if (t in THEME_TAGS) return THEME_TAGS[t]
  }
  if (tags.includes('endgame')) return 'endgameOther'
  return 'gainMaterial'
}

/** Compacta una línea de Lichess a las 8 columnas que usa parseLine (ahorra ~33% de tamaño). */
function compactLine(cols: string[]): string {
  return cols.slice(0, 8).join(',')
}

function existingBaseIds(): { ids: Set<string>; games: Set<string> } {
  const ids = new Set<string>()
  const games = new Set<string>()
  for (const file of readdirSync(FOLDER)) {
    if (!/\.(txt|csv)$/.test(file) || file.startsWith('lichess-')) continue
    const text = readFileSync(join(FOLDER, file), 'utf8')
    for (const entry of parseBank(text).entries) ids.add(entry.id)
    if (file.endsWith('.csv')) {
      for (const raw of text.split(/\r?\n/)) {
        const cols = raw.split(',')
        if (cols[8]) games.add(normalizeGame(cols[8]))
      }
    }
  }
  return { ids, games }
}

interface Candidate {
  compact: string
  id: string
  game: string
  category: string
  color: 'w' | 'b'
  phase: 'opening' | 'middlegame' | 'endgame'
  rating: number
  popularity: number
  nbPlays: number
}

interface Reservoir {
  items: Candidate[]
  seen: number
}

async function extractCandidates(zstPath: string, outDir: string) {
  mkdirSync(outDir, { recursive: true })
  const rng = mulberry32(SEED)
  const { ids: baseIds, games: baseGames } = existingBaseIds()
  console.log(`Excluyendo ${baseIds.size} posiciones base existentes.`)

  // Depósitos por (bandIndex | category | color) para muestreo uniforme sin saturar RAM.
  const capPerStratum = 520
  const reservoirs = new Map<string, Reservoir>()

  const stream = zstPath.endsWith('.zst')
    ? createReadStream(zstPath).pipe(createZstdDecompress())
    : createReadStream(zstPath)
  const rl = createInterface({ input: stream, crlfDelay: Infinity })

  let lines = 0
  let accepted = 0
  for await (const raw of rl) {
    lines++
    if (lines === 1 && raw.startsWith('PuzzleId,')) continue
    const cols = raw.split(',')
    if (cols.length < 9) continue

    const rating = Number(cols[3])
    const rd = Number(cols[4])
    if (rd > 90) continue

    const bandIdx = BANDS.findIndex((b) => rating >= b.min && rating <= b.max)
    if (bandIdx < 0) continue
    const band = BANDS[bandIdx]

    const popularity = Number(cols[5])
    const nbPlays = Number(cols[6])
    if (popularity < band.minPop || nbPlays < band.minPlays) continue

    const fen = cols[1]
    const moves = cols[2].split(' ')
    if (moves.length < 2 || moves.length % 2 !== 0) continue

    const tags = cols[7] ? cols[7].split(' ') : []
    if (tags.includes('equality')) continue
    const isMate = tags.some((t) => t === 'mate' || t.startsWith('mateIn'))
    if (!isMate && moves.length < 4) continue

    const id = problemId(fen)
    if (baseIds.has(id)) continue
    const game = normalizeGame(cols[8])
    if (game && baseGames.has(game)) continue

    const category = classifyCategory(tags)
    const color: 'w' | 'b' = fen.split(' ')[1] === 'w' ? 'b' : 'w'
    const phase: 'opening' | 'middlegame' | 'endgame' = tags.includes('endgame')
      ? 'endgame'
      : tags.includes('opening')
        ? 'opening'
        : 'middlegame'

    const key = `${bandIdx}|${category}|${color}`
    let res = reservoirs.get(key)
    if (!res) {
      res = { items: [], seen: 0 }
      reservoirs.set(key, res)
    }
    res.seen++
    accepted++
    const cand: Candidate = {
      compact: compactLine(cols),
      id,
      game,
      category,
      color,
      phase,
      rating,
      popularity,
      nbPlays,
    }
    if (res.items.length < capPerStratum) {
      res.items.push(cand)
    } else {
      const j = Math.floor(rng() * res.seen)
      if (j < capPerStratum) res.items[j] = cand
    }

    if (lines % 1_000_000 === 0) {
      console.log(`  ... ${(lines / 1_000_000).toFixed(1)}M líneas leídas (${accepted.toLocaleString('es-ES')} candidatas)`)
    }
  }

  console.log(`Total leídas: ${lines.toLocaleString('es-ES')} líneas (${accepted.toLocaleString('es-ES')} candidatas válidas).`)

  // Agrupar por banda y escribir ficheros de candidatos con gameUrl separado para deduplicar entre bandas si hiciera falta.
  const byBand: Candidate[][] = BANDS.map(() => [])
  for (const [key, res] of reservoirs) {
    const bandIdx = Number(key.split('|')[0])
    byBand[bandIdx].push(...res.items)
  }

  for (let i = 0; i < BANDS.length; i++) {
    const band = BANDS[i]
    const list = byBand[i]
    const outPath = join(outDir, `band-${band.slug}.tsv`)
    const body = list
      .map((c) => `${c.compact}\t${c.game}\t${c.category}\t${c.color}\t${c.phase}`)
      .join('\n')
    writeFileSync(outPath, `${body}\n`)
    console.log(`  band-${band.slug}: ${list.length} candidatas (objetivo ${band.target})`)
  }
}

function buildBand(slug: string, candDir: string, overrideTarget?: number) {
  const bandIdx = BANDS.findIndex((b) => b.slug === slug)
  if (bandIdx < 0) throw new Error(`Banda desconocida: ${slug}`)
  const band = BANDS[bandIdx]
  const target = overrideTarget ?? band.target
  const tsvPath = join(candDir, `band-${band.slug}.tsv`)
  if (!existsSync(tsvPath)) throw new Error(`No existe ${tsvPath}`)

  const rng = mulberry32(SEED + bandIdx * 997)
  const { ids: baseIds, games: baseGames } = existingBaseIds()
  const usedIds = new Set<string>(baseIds)
  const usedGames = new Set<string>(baseGames)

  // Conservar íntegras las líneas ya numeradas (#N) de esta banda si se vuelve a ejecutar --build.
  const preservedLines: { line: string; rating: number }[] = []
  const existingBandFiles = readdirSync(FOLDER)
    .filter((f) => f === `lichess-${band.slug}.csv` || new RegExp(`^lichess-${band.slug}-[a-z]\\.csv$`).test(f))
    .sort()
  for (const file of existingBandFiles) {
    for (const raw of readFileSync(join(FOLDER, file), 'utf8').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line) continue
      const entry = parseBank(line).entries[0]
      if (!entry || entry.number === undefined || usedIds.has(entry.id)) continue
      usedIds.add(entry.id)
      preservedLines.push({ line, rating: entry.rating })
    }
  }
  const remainingTarget = Math.max(0, target - preservedLines.length)

  interface Row {
    compact: string
    game: string
    category: string
    color: 'w' | 'b'
    phase: string
    rating: number
  }

  const byCat = new Map<string, Row[]>()
  for (const raw of readFileSync(tsvPath, 'utf8').split(/\r?\n/)) {
    if (!raw.trim()) continue
    const [compact, game, category, color, phase] = raw.split('\t')
    const cols = compact.split(',')
    const rating = Number(cols[3])
    const list = byCat.get(category) ?? []
    list.push({ compact, game, category, color: color as 'w' | 'b', phase, rating })
    byCat.set(category, list)
  }

  // Barajar cada categoría
  for (const list of byCat.values()) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
  }

  const totalWeight = Object.values(CATEGORY_WEIGHTS).reduce((a, b) => a + b, 0)
  const quotas = new Map<string, number>()
  for (const [cat, w] of Object.entries(CATEGORY_WEIGHTS)) {
    quotas.set(cat, remainingTarget > 0 ? Math.max(1, Math.round((w / totalWeight) * remainingTarget)) : 0)
  }

  const selected: Row[] = []
  const colorCount = { w: 0, b: 0 }
  let invalid = 0

  const tryPick = (row: Row): boolean => {
    const parsed = parseBank(row.compact).entries[0]
    if (!parsed) {
      invalid++
      return false
    }
    if (usedIds.has(parsed.id) || (row.game && usedGames.has(row.game))) return false
    try {
      resolveProblem(parsed)
    } catch {
      invalid++
      return false
    }
    usedIds.add(parsed.id)
    if (row.game) usedGames.add(row.game)
    colorCount[row.color]++
    selected.push(row)
    return true
  }

  // Ronda 1: cumplir cupos por categoría priorizando balance de color
  const catOrder = Object.keys(CATEGORY_WEIGHTS).sort(
    (a, b) => (byCat.get(a)?.length ?? 0) - (byCat.get(b)?.length ?? 0),
  )

  for (const cat of catOrder) {
    const want = quotas.get(cat) ?? 0
    const pool = byCat.get(cat) ?? []
    let picked = 0
    const wList = pool.filter((r) => r.color === 'w')
    const bList = pool.filter((r) => r.color === 'b')
    let wi = 0
    let bi = 0
    while (picked < want && (wi < wList.length || bi < bList.length)) {
      const preferW = colorCount.w <= colorCount.b
      let row: Row | undefined
      if (preferW && wi < wList.length) row = wList[wi++]
      else if (!preferW && bi < bList.length) row = bList[bi++]
      else if (wi < wList.length) row = wList[wi++]
      else if (bi < bList.length) row = bList[bi++]
      if (row && tryPick(row)) picked++
    }
  }

  // Ronda 2: rellenar hasta target con sobrantes en round-robin por categoría
  const leftovers: Row[][] = catOrder
    .map((cat) => (byCat.get(cat) ?? []).filter((r) => !usedGames.has(r.game)))
    .filter((l) => l.length > 0)

  let progress = true
  while (selected.length < remainingTarget && progress) {
    progress = false
    for (const list of leftovers) {
      if (selected.length >= remainingTarget) break
      while (list.length > 0) {
        const row = list.pop()!
        if (tryPick(row)) {
          progress = true
          break
        }
      }
    }
  }

  // Combinar líneas preservadas (con su #N intacto) + nuevas, ordenadas por rating
  const allRows = [
    ...preservedLines,
    ...selected.map((r) => ({ line: r.compact, rating: r.rating })),
  ].sort((a, b) => a.rating - b.rating)

  const outFile = join(FOLDER, `lichess-${band.slug}.csv`)
  for (const file of existingBandFiles) {
    if (file !== `lichess-${band.slug}.csv`) unlinkSync(join(FOLDER, file))
  }
  const content = `${allRows.map((r) => r.line).join('\n')}\n`
  writeFileSync(outFile, content)

  const mates = selected.filter((r) => r.category.startsWith('mate')).length
  const endgames = selected.filter((r) => r.phase === 'endgame').length
  const bytes = Buffer.byteLength(content, 'utf8')
  console.log(
    `[lichess-${band.slug}.csv] ${allRows.length}/${target} puzzles (preservados:${preservedLines.length}, nuevos:${selected.length}) | ${(bytes / 1024).toFixed(1)} KB | W:${colorCount.w} B:${colorCount.b} | mates:${mates} | finales:${endgames} | rechazados:${invalid}`,
  )
}

function printStats() {
  const files = readdirSync(FOLDER).filter((f) => /\.(txt|csv)$/.test(f)).sort()
  let totalEntries = 0
  let totalBytes = 0
  const ids = new Set<string>()
  let dupes = 0
  for (const file of files) {
    const full = join(FOLDER, file)
    const text = readFileSync(full, 'utf8')
    const { entries, errors } = parseBank(text)
    let fileDupes = 0
    for (const e of entries) {
      if (ids.has(e.id)) {
        dupes++
        fileDupes++
      }
      ids.add(e.id)
    }
    const kb = Buffer.byteLength(text, 'utf8') / 1024
    totalBytes += Buffer.byteLength(text, 'utf8')
    totalEntries += entries.length
    console.log(
      `  ${file.padEnd(26)} ${String(entries.length).padStart(5)} puzzles  ${kb.toFixed(1).padStart(7)} KB  err:${errors.length}  dup:${fileDupes}`,
    )
  }
  console.log(
    `\nTOTAL: ${ids.size} únicos (${totalEntries} filas, ${dupes} duplicados) | ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
  )
}

function dedupeShards() {
  const baseFiles = readdirSync(FOLDER)
    .filter((f) => /\.(txt|csv)$/.test(f) && !f.startsWith('lichess-'))
    .sort()
  const shardFiles = readdirSync(FOLDER)
    .filter((f) => /^lichess-.*\.csv$/.test(f))
    .sort()

  const seen = new Set<string>()
  for (const file of baseFiles) {
    for (const e of parseBank(readFileSync(join(FOLDER, file), 'utf8')).entries) seen.add(e.id)
  }

  let removed = 0
  for (const file of shardFiles) {
    const full = join(FOLDER, file)
    const kept: string[] = []
    for (const raw of readFileSync(full, 'utf8').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line) continue
      const entry = parseBank(line).entries[0]
      if (!entry || seen.has(entry.id)) {
        removed++
        continue
      }
      seen.add(entry.id)
      kept.push(line)
    }
    writeFileSync(full, `${kept.join('\n')}\n`)
  }
  console.log(`Deduplicación cruzada completada: ${removed} duplicados eliminados. Total únicos: ${seen.size}`)
}

function splitLargeShards(maxLines = 600) {
  const shardFiles = readdirSync(FOLDER)
    .filter((f) => /^lichess-.*\.csv$/.test(f))
    .sort()

  // Agrupar por banda de ELO para evitar sufijos encadenados (-a-a) y conservar intactos los #N.
  const byBand = new Map<string, string[]>()
  for (const file of shardFiles) {
    const m = file.match(/^(lichess-\d{4}-(?:\d{4}|plus))(?:-[a-z]+)?\.csv$/)
    if (!m) continue
    const list = byBand.get(m[1]) ?? []
    list.push(file)
    byBand.set(m[1], list)
  }

  let totalFiles = 0
  for (const [bandBase, files] of byBand) {
    const lines = files.flatMap((file) =>
      readFileSync(join(FOLDER, file), 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    )
    for (const file of files) unlinkSync(join(FOLDER, file))
    if (lines.length <= maxLines) {
      writeFileSync(join(FOLDER, `${bandBase}.csv`), `${lines.join('\n')}\n`)
      totalFiles++
      continue
    }
    const parts = Math.ceil(lines.length / maxLines)
    const chunkSize = Math.ceil(lines.length / parts)
    for (let i = 0; i < parts; i++) {
      const suffix = String.fromCharCode(97 + i) // a..z
      const slice = lines.slice(i * chunkSize, (i + 1) * chunkSize)
      writeFileSync(join(FOLDER, `${bandBase}-${suffix}.csv`), `${slice.join('\n')}\n`)
      totalFiles++
    }
  }
  console.log(`Reorganizados ${byBand.size} bandas en ${totalFiles} archivos (máx. ${maxLines} puzzles/archivo, #N preservados).`)
}

async function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--extract') {
    await extractCandidates(args[1], args[2])
  } else if (args[0] === '--build') {
    const targetIdx = args.indexOf('--target')
    const target = targetIdx >= 0 ? Number(args[targetIdx + 1]) : undefined
    buildBand(args[1], args[2], target)
  } else if (args[0] === '--dedupe') {
    dedupeShards()
  } else if (args[0] === '--split') {
    splitLargeShards(args[1] ? Number(args[1]) : 1100)
  } else if (args[0] === '--stats') {
    printStats()
  } else {
    console.error('Uso: --extract <zst> <outDir> | --build <slug> <candDir> [--target N] | --dedupe | --split [maxLines] | --stats')
    process.exit(1)
  }
}

await main()
