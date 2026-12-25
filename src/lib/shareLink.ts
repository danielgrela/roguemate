import { validateFen } from 'chess.js'
import { SEED } from './pages.ts'

/**
 * Dirección pública de los enlaces compartidos. Es fija porque `location` no sirve para quien los recibe:
 * en la app de Capacitor es https://localhost.
 */
export const SITE_URL = 'https://chessrun.danielgrela.com/'

export const DAILY_URL = `${SITE_URL}#/problemas/daily`

export const problemUrl = (number: number) => `${SITE_URL}#/problemas/${number}`

export const seedUrl = (seed: string) => `${SITE_URL}#/jugar/${SEED}${encodeURIComponent(seed)}`

export interface SharedChallenge {
  fen: string
  best?: string
  title?: string
  elo?: number
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4)
  const bin = atob(padded)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

export function encodeChallenge(data: SharedChallenge): string {
  const compact: Record<string, string | number> = { f: data.fen }
  if (data.best) compact.b = data.best
  if (data.title) compact.t = data.title.slice(0, 60)
  if (data.elo) compact.e = Math.round(data.elo)
  return toBase64Url(JSON.stringify(compact))
}

export function decodeChallenge(payload: string): SharedChallenge | null {
  try {
    const raw = JSON.parse(fromBase64Url(payload)) as { f?: unknown; b?: unknown; t?: unknown; e?: unknown }
    if (typeof raw.f !== 'string' || !validateFen(raw.f).ok) return null
    return {
      fen: raw.f,
      best: typeof raw.b === 'string' && raw.b.length >= 4 ? raw.b : undefined,
      title: typeof raw.t === 'string' ? raw.t.slice(0, 60) : undefined,
      elo: typeof raw.e === 'number' && Number.isFinite(raw.e) ? raw.e : undefined,
    }
  } catch {
    return null
  }
}

export function challengeUrl(data: SharedChallenge): string {
  return `${SITE_URL}#/reto/${encodeChallenge(data)}`
}

/** Devuelve si se pudo copiar: sin permiso o sin HTTPS el portapapeles no está disponible. */
export async function copyLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url)
    return true
  } catch {
    return false
  }
}
