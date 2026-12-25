import { parseBank, type ProblemEntry } from '../lib/problems.ts'

// Cualquier .txt o .csv de esta carpeta entra solo en el banco: no hay que registrarlo en ningún sitio.
const files = import.meta.glob<string>('./*.{txt,csv}', { query: '?raw', import: 'default', eager: true })

const byId = new Map<string, ProblemEntry>()
for (const [file, text] of Object.entries(files)) {
  const { entries, errors } = parseBank(text)
  for (const e of entries) byId.set(e.id, e)
  if (errors.length) console.warn(`Problemas con errores en ${file}:\n${errors.join('\n')}`)
}

export const PROBLEMS: readonly ProblemEntry[] = [...byId.values()]
