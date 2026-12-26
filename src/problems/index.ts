import { folder, index, names } from 'virtual:problems'
import { ProblemBank } from '../lib/problemBank.ts'

/** El banco publicado ya no es el de esta página: hay una versión más nueva de la app. */
export class OutdatedBankError extends Error {}

const HASH = 8

// Cualquier .txt o .csv de esta carpeta entra solo en el banco: los compila scripts/bank.ts al arrancar Vite.
export const BANK = new ProblemBank(index, async (part) => {
  const name = names.slice(part * HASH, (part + 1) * HASH)
  const response = await fetch(`${import.meta.env.BASE_URL}${folder}${name}.bin`)
  if (response.status === 404) throw new OutdatedBankError()
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
})
