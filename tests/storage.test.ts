import { beforeEach, describe, expect, it } from 'vitest'
import {
  computeChecksum, createResilientStorage, readEmergencySnapshot, runIntentionalReset, saveEmergencySnapshot,
} from '../src/lib/storage.ts'
import { restoreBackup } from '../src/store/backup.ts'
import {
  exportProfile, getProfileEmergencySnapshot, PROFILE_STORAGE_KEY, recoverProfileEmergencySnapshot, useProfile,
} from '../src/store/profile.ts'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  quotaBytes = Infinity

  get length(): number {
    return this.map.size
  }

  clear(): void {
    this.map.clear()
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  setItem(key: string, value: string): void {
    const nextSize = this.totalBytes(key) + value.length
    if (nextSize > this.quotaBytes) {
      const err = new Error('QuotaExceededError')
      err.name = 'QuotaExceededError'
      throw err
    }
    this.map.set(key, value)
  }

  private totalBytes(excludingKey: string): number {
    let total = 0
    for (const [k, v] of this.map) {
      if (k !== excludingKey) total += v.length
    }
    return total
  }
}

let mem: MemoryStorage

beforeEach(() => {
  mem = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', {
    value: mem,
    configurable: true,
    writable: true,
  })
})

describe('almacenamiento resistente', () => {
  const isEnvelope = (p: unknown) => !!p && typeof p === 'object' && 'state' in p
  const isPopulated = (p: unknown) => Boolean((p as { state?: { onboarded?: boolean } })?.state?.onboarded)

  it('recupera automáticamente desde bak1 si la clave principal se corrompe', () => {
    const storage = createResilientStorage({ validate: isEnvelope, mirror: true })
    const v1 = JSON.stringify({ state: { onboarded: true, rating: 950 }, version: 1 })
    const v2 = JSON.stringify({ state: { onboarded: true, rating: 1020 }, version: 1 })

    storage.setItem('test-key', v1)
    storage.setItem('test-key', v2)

    // Corrompemos la clave principal simulando un corte a mitad de escritura.
    mem.setItem('test-key', '{"state":{"onboarded":tr')

    const recovered = storage.getItem('test-key')
    expect(recovered).toBe(v1)
    expect(mem.getItem('test-key')).toBe(v1)
  })

  it('descarta copias corruptas por checksum y cae a bak2', () => {
    const storage = createResilientStorage({ validate: isEnvelope, mirror: true })
    const v2 = JSON.stringify({ state: { onboarded: true, rating: 1100 }, version: 1 })
    const goodBak2 = JSON.stringify({ v: 1, ts: 1000, checksum: computeChecksum(v2), raw: v2 })
    const badBak1 = JSON.stringify({ v: 1, ts: 2000, checksum: 'deadbeef', raw: '{"state":{"onboarded":true}}' })

    mem.setItem('test-key', 'INVALID JSON')
    mem.setItem('test-key:bak1', badBak1)
    mem.setItem('test-key:bak2', goodBak2)

    expect(storage.getItem('test-key')).toBe(v2)
  })

  it('bloquea sobrescrituras accidentales de un estado con progreso por uno vacío', () => {
    const storage = createResilientStorage({ validate: isEnvelope, isPopulated, mirror: true })
    const populated = JSON.stringify({ state: { onboarded: true, rating: 1200 }, version: 1 })
    const empty = JSON.stringify({ state: { onboarded: false, rating: 600 }, version: 1 })

    storage.setItem('test-key', populated)
    // Intento accidental (sin runIntentionalReset): debe ser bloqueado.
    storage.setItem('test-key', empty)
    expect(mem.getItem('test-key')).toBe(populated)

    // Borrado explícito e intencional: sí está permitido.
    runIntentionalReset('test-key', () => {
      storage.setItem('test-key', empty)
    })
    expect(mem.getItem('test-key')).toBe(empty)
  })

  it('poda datos opcionales ante QuotaExceededError sin perder el estado', () => {
    const storage = createResilientStorage({
      validate: isEnvelope,
      mirror: true,
      trimOnQuota: (raw) => {
        const parsed = JSON.parse(raw) as { state: { heavy?: string; rating: number }; version: number }
        return JSON.stringify({ ...parsed, state: { rating: parsed.state.rating } })
      },
    })
    mem.quotaBytes = 200
    const big = JSON.stringify({ state: { rating: 1450, heavy: 'x'.repeat(500) }, version: 1 })

    expect(() => storage.setItem('test-key', big)).not.toThrow()
    const saved = JSON.parse(mem.getItem('test-key')!) as { state: { rating: number; heavy?: string } }
    expect(saved.state.rating).toBe(1450)
    expect(saved.state.heavy).toBeUndefined()
  })

  it('guarda y lee copias de emergencia con checksum válido', () => {
    const payload = JSON.stringify({ state: { onboarded: true }, version: 1 })
    expect(saveEmergencySnapshot('k', payload, 'reset')).toBe(true)
    const snap = readEmergencySnapshot('k')
    expect(snap).not.toBeNull()
    expect(snap!.reason).toBe('reset')
    expect(snap!.raw).toBe(payload)
  })
})

describe('protección del perfil ante acciones destructivas', () => {
  it('crea copia de emergencia al borrar todo y permite recuperarla íntegra', () => {
    useProfile.getState().onboard(1350)
    useProfile.getState().rename('Magnus')
    expect(useProfile.getState().rating).toBe(1350)
    expect(useProfile.getState().name).toBe('Magnus')

    useProfile.getState().reset()
    expect(useProfile.getState().onboarded).toBe(false)
    expect(useProfile.getState().name).toBe('')

    const snap = getProfileEmergencySnapshot()
    expect(snap).not.toBeNull()
    expect(snap!.reason).toBe('reset')
    expect(snap!.rating).toBe(1350)

    expect(recoverProfileEmergencySnapshot()).toBe(true)
    expect(useProfile.getState().onboarded).toBe(true)
    expect(useProfile.getState().rating).toBe(1350)
    expect(useProfile.getState().name).toBe('Magnus')
  })

  it('crea copia de emergencia antes de restaurar y rechaza archivos inválidos sin borrar nada', () => {
    useProfile.getState().onboard(1100)
    useProfile.getState().rename('Original')
    const backupA = JSON.parse(exportProfile())

    useProfile.getState().onboard(1600)
    useProfile.getState().rename('Actual')

    // Archivo inválido: lanza error y no toca el perfil actual.
    expect(() => useProfile.getState().restore({ foo: 'bar' })).toThrow()
    expect(useProfile.getState().name).toBe('Actual')
    expect(useProfile.getState().rating).toBe(1600)

    // Restauración válida: guarda copia de emergencia del estado "Actual".
    useProfile.getState().restore(backupA)
    expect(useProfile.getState().name).toBe('Original')
    expect(useProfile.getState().rating).toBe(1100)

    const snap = getProfileEmergencySnapshot()
    expect(snap).not.toBeNull()
    expect(snap!.reason).toBe('restore')
    expect(snap!.rating).toBe(1600)

    // Podemos volver al estado previo con la copia de emergencia.
    expect(recoverProfileEmergencySnapshot()).toBe(true)
    expect(useProfile.getState().name).toBe('Actual')
    expect(useProfile.getState().rating).toBe(1600)

    // Limpieza para no dejar basura en memoria entre tests.
    runIntentionalReset(PROFILE_STORAGE_KEY, () => useProfile.getState().reset())
  })
})

describe('copia en archivo', () => {
  it('lleva el progreso a un dispositivo vacío y rechaza otros archivos sin tocar nada', async () => {
    const profile = useProfile.getState()
    profile.reset()
    profile.onboard(1400)
    profile.rename('Ana')
    const file = new File([exportProfile()], 'chessrun.json')
    profile.reset()
    await restoreBackup(file)
    expect(useProfile.getState()).toMatchObject({ name: 'Ana', rating: 1400, onboarded: true })

    await expect(restoreBackup(new File(['{"a":1}'], 'otro.json'))).rejects.toThrow()
    await expect(restoreBackup(new File(['no es json'], 'foto.png'))).rejects.toThrow()
    expect(useProfile.getState().name).toBe('Ana')
  })
})
