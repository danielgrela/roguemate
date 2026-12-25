// Pone a cada problema de src/problems su número fijo, el «#123» que se ve en la app y va en los enlaces.
//   npm run number              numera los que no lo tienen y deja los demás como están
//   npm run number -- carpeta   lo mismo en otra carpeta
// Un número publicado no se cambia ni se reutiliza: los enlaces compartidos dejarían de llevar a su problema.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseBank } from '../src/lib/problems.ts'

const folder = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'problems')
const files = readdirSync(folder).filter((f) => /\.(txt|csv)$/.test(f)).sort()

const lines = files.flatMap((file) =>
  readFileSync(join(folder, file), 'utf8').split('\n').map((raw) => {
    const text = raw.trimEnd()
    return { file, text, end: raw.slice(text.length), entry: parseBank(text).entries[0] }
  }))

const numbers = new Set<number>()
const positions = new Set<string>()
const problems: string[] = []
let last = 0
for (const { file, entry } of lines) {
  if (!entry) continue
  if (positions.has(entry.id)) problems.push(`${file}: posición repetida: ${entry.fen}`)
  positions.add(entry.id)
  if (!entry.number) continue
  if (numbers.has(entry.number)) problems.push(`${file}: número repetido: #${entry.number}`)
  numbers.add(entry.number)
  last = Math.max(last, entry.number)
}

if (problems.length) {
  // Numerar así dejaría enlaces que llevan a otro problema.
  console.error(`${problems.join('\n')}\n\nNo se ha numerado nada: corrige antes estos ${problems.length} avisos.`)
  process.exitCode = 1
} else {
  let added = 0
  for (const line of lines) {
    if (!line.entry || line.entry.number) continue
    line.text += `${line.file.endsWith('.csv') ? ',' : ' | '}#${++last}`
    added++
  }
  for (const file of files) {
    const own = lines.filter((l) => l.file === file)
    writeFileSync(join(folder, file), own.map((l) => l.text + l.end).join('\n'))
  }
  console.log(`${added} numerados, ${positions.size} en total. El último es #${last}.`)
}
