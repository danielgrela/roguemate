import type { StateStorage } from 'zustand/middleware'

const IDB_NAME = 'chessrun-vault'
const IDB_VERSION = 1
const IDB_STORE = 'kv'
const BACKUP_ROTATE_MS = 60_000

export type SnapshotReason = 'reset' | 'restore' | 'auto'

export interface StoredEnvelope {
  v: 1
  ts: number
  checksum: string
  raw: string
  reason?: SnapshotReason
}

export interface EmergencySnapshotMeta {
  ts: number
  reason: SnapshotReason
  raw: string
}

export interface ResilientStorageOptions {
  /** Valida que el JSON parseado tenga la estructura esperada del store. */
  validate?: (parsed: unknown) => boolean
  /** Indica si el JSON parseado contiene progreso real (para bloquear sobrescrituras vacías accidentales). */
  isPopulated?: (parsed: unknown) => boolean
  /** Si localStorage se llena, reduce el tamaño del payload conservando lo importante. */
  trimOnQuota?: (raw: string) => string | null
  /** Habilita copias rotativas y espejo en IndexedDB (por defecto true). */
  mirror?: boolean
}

const intentionalResetKeys = new Set<string>()
let idbPromise: Promise<IDBDatabase | null> | null = null

/** Hash FNV-1a de 32 bits para detectar escrituras truncadas o corruptas. */
export function computeChecksum(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function makeEnvelope(raw: string, reason?: SnapshotReason, ts = Date.now()): StoredEnvelope {
  return {
    v: 1,
    ts,
    checksum: computeChecksum(raw),
    raw,
    ...(reason ? { reason } : {}),
  }
}

function parseEnvelope(text: string | null): StoredEnvelope | null {
  if (!text) return null
  try {
    const obj = JSON.parse(text) as Partial<StoredEnvelope>
    if (
      obj &&
      obj.v === 1 &&
      typeof obj.ts === 'number' &&
      typeof obj.raw === 'string' &&
      typeof obj.checksum === 'string' &&
      computeChecksum(obj.raw) === obj.checksum
    ) {
      return obj as StoredEnvelope
    }
  } catch {
    // JSON corrupto o truncado
  }
  return null
}

function parseValidJson(raw: string | null, validate?: (parsed: unknown) => boolean): unknown | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (validate && !validate(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) return null
    return globalThis.localStorage
  } catch {
    return null
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { name?: string; code?: number }
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  )
}

function openVault(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!idbPromise) {
    idbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION)
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE)
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => {
          idbPromise = null
          resolve(null)
        }
      } catch {
        idbPromise = null
        resolve(null)
      }
    })
  }
  return idbPromise
}

async function idbGet(key: string): Promise<StoredEnvelope | null> {
  const db = await openVault()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(key)
      req.onsuccess = () => {
        const val = req.result as StoredEnvelope | undefined
        if (
          val &&
          val.v === 1 &&
          typeof val.raw === 'string' &&
          typeof val.checksum === 'string' &&
          computeChecksum(val.raw) === val.checksum
        ) {
          resolve(val)
        } else {
          resolve(null)
        }
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbPut(key: string, env: StoredEnvelope): Promise<boolean> {
  const db = await openVault()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(env, key)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

async function idbDelete(key: string): Promise<void> {
  const db = await openVault()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

const bak1Key = (name: string) => `${name}:bak1`
const bak2Key = (name: string) => `${name}:bak2`
const emergencyKey = (name: string) => `${name}:emergency`

function safeLocalSet(ls: Storage, key: string, value: string): boolean {
  try {
    ls.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function rotateLocalBackup(ls: Storage, name: string, previousValidRaw: string): void {
  const now = Date.now()
  const existingBak1 = parseEnvelope(ls.getItem(bak1Key(name)))
  if (existingBak1 && existingBak1.raw === previousValidRaw) return
  if (existingBak1 && now - existingBak1.ts >= BACKUP_ROTATE_MS) {
    safeLocalSet(ls, bak2Key(name), JSON.stringify(existingBak1))
  }
  const env = makeEnvelope(previousValidRaw, 'auto', now)
  safeLocalSet(ls, bak1Key(name), JSON.stringify(env))
}

/**
 * Permite que la siguiente escritura sobre `key` guarde un estado vacío (p. ej. tras "Borrar todo").
 * Se consume automáticamente tras usarse o al terminar el callback.
 */
export function runIntentionalReset<T>(key: string, fn: () => T): T {
  intentionalResetKeys.add(key)
  try {
    return fn()
  } finally {
    intentionalResetKeys.delete(key)
  }
}

/**
 * Guarda una copia de emergencia antes de una acción destructiva (borrar todo o restaurar copia).
 */
export function saveEmergencySnapshot(key: string, raw: string, reason: SnapshotReason): boolean {
  const env = makeEnvelope(raw, reason)
  const ls = getLocalStorage()
  let savedLocal = false
  if (ls) {
    savedLocal = safeLocalSet(ls, emergencyKey(key), JSON.stringify(env))
    if (!savedLocal) {
      // Si falta espacio, liberamos el backup más antiguo y reintentamos.
      try { ls.removeItem(bak2Key(key)) } catch { /* noop */ }
      savedLocal = safeLocalSet(ls, emergencyKey(key), JSON.stringify(env))
    }
  }
  void idbPut(emergencyKey(key), env)
  return savedLocal
}

/** Lee la copia de emergencia más reciente desde localStorage (síncrono). */
export function readEmergencySnapshot(key: string): EmergencySnapshotMeta | null {
  const ls = getLocalStorage()
  if (!ls) return null
  const env = parseEnvelope(ls.getItem(emergencyKey(key)))
  if (!env) return null
  return { ts: env.ts, reason: env.reason ?? 'auto', raw: env.raw }
}

/** Lee la copia de emergencia desde localStorage o IndexedDB (asíncrono). */
export async function readEmergencySnapshotAsync(key: string): Promise<EmergencySnapshotMeta | null> {
  const local = readEmergencySnapshot(key)
  const remote = await idbGet(emergencyKey(key))
  if (local && remote) {
    return local.ts >= remote.ts
      ? local
      : { ts: remote.ts, reason: remote.reason ?? 'auto', raw: remote.raw }
  }
  if (local) return local
  if (remote) {
    const ls = getLocalStorage()
    if (ls) safeLocalSet(ls, emergencyKey(key), JSON.stringify(remote))
    return { ts: remote.ts, reason: remote.reason ?? 'auto', raw: remote.raw }
  }
  return null
}

/**
 * Crea un adaptador `StateStorage` resistente para Zustand `persist`:
 * - Recuperación síncrona desde copias rotativas si el valor principal está corrupto o vacío.
 * - Protección contra sobrescritura accidental de un perfil poblado con un estado vacío.
 * - Manejo de `QuotaExceededError` podando datos prescindibles sin perder el progreso.
 * - Espejo automático en IndexedDB para sobrevivir a purgas de localStorage.
 */
export function createResilientStorage(options: ResilientStorageOptions = {}): StateStorage {
  const { validate, isPopulated, trimOnQuota, mirror = true } = options

  return {
    getItem: (name: string): string | null => {
      const ls = getLocalStorage()
      if (!ls) return null

      const primary = ls.getItem(name)
      if (parseValidJson(primary, validate) !== null) {
        return primary
      }

      // El valor principal falta o está corrupto: intentamos recuperar de bak1 y bak2.
      for (const backupKey of [bak1Key(name), bak2Key(name)]) {
        const env = parseEnvelope(ls.getItem(backupKey))
        if (env && parseValidJson(env.raw, validate) !== null) {
          safeLocalSet(ls, name, env.raw)
          return env.raw
        }
      }

      return null
    },

    setItem: (name: string, value: string): void => {
      const parsedNew = parseValidJson(value, validate)
      if (parsedNew === null) {
        // Nunca escribimos JSON inválido o corrupto.
        return
      }

      const ls = getLocalStorage()
      const allowEmpty = intentionalResetKeys.has(name)

      if (ls) {
        const currentRaw = ls.getItem(name)
        const parsedCurrent = parseValidJson(currentRaw, validate)

        // Bloquea sobrescrituras accidentales: no dejar que un estado vacío machaque uno con progreso.
        if (
          !allowEmpty &&
          isPopulated &&
          parsedCurrent !== null &&
          isPopulated(parsedCurrent) &&
          !isPopulated(parsedNew)
        ) {
          return
        }

        // Antes de sobrescribir un estado válido distinto, rotamos copia de seguridad local.
        if (mirror && currentRaw && parsedCurrent !== null && currentRaw !== value) {
          rotateLocalBackup(ls, name, currentRaw)
        }

        let payloadToStore = value
        try {
          ls.setItem(name, payloadToStore)
        } catch (err) {
          if (!isQuotaError(err)) return
          // 1. Liberar backup antiguo y reintentar.
          try { ls.removeItem(bak2Key(name)) } catch { /* noop */ }
          try {
            ls.setItem(name, payloadToStore)
          } catch {
            // 2. Si sigue sin caber, podar datos pesados opcionales (p. ej. análisis antiguos).
            const trimmed = trimOnQuota?.(value)
            if (trimmed && parseValidJson(trimmed, validate) !== null) {
              payloadToStore = trimmed
              safeLocalSet(ls, name, payloadToStore)
            }
          }
        }
      }

      // Espejo asíncrono en IndexedDB (siempre guardamos el payload completo).
      if (mirror) {
        const env = makeEnvelope(value)
        void idbPut(name, env)
      }
    },

    removeItem: (name: string): void => {
      const ls = getLocalStorage()
      if (ls) {
        try { ls.removeItem(name) } catch { /* noop */ }
      }
      if (mirror) {
        void idbDelete(name)
      }
    },
  }
}

/**
 * Solicita almacenamiento persistente al navegador para evitar que el sistema borre
 * los datos locales automáticamente cuando hay poco espacio.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
    const already = await navigator.storage.persisted?.()
    if (already) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

/**
 * Sincroniza `localStorage` con el espejo de IndexedDB al arrancar la app:
 * - Si `localStorage` perdió los datos (o está vacío/corrupto) pero IndexedDB tiene un respaldo válido,
 *   restaura los datos a `localStorage` y devuelve `true` para rehidratar el store.
 * - Si `localStorage` tiene datos válidos, asegura que IndexedDB tenga copia actualizada.
 */
export async function syncFromVault(
  key: string,
  options: Pick<ResilientStorageOptions, 'validate' | 'isPopulated'> = {},
): Promise<boolean> {
  const ls = getLocalStorage()
  if (!ls) return false

  const localRaw = ls.getItem(key)
  const localParsed = parseValidJson(localRaw, options.validate)
  const localPopulated = localParsed !== null && (options.isPopulated ? options.isPopulated(localParsed) : true)

  const vaultEnv = await idbGet(key)
  const vaultParsed = vaultEnv ? parseValidJson(vaultEnv.raw, options.validate) : null
  const vaultPopulated = vaultParsed !== null && (options.isPopulated ? options.isPopulated(vaultParsed) : true)

  // Si falta en localStorage (o está corrupto/vacío) y en IndexedDB hay datos válidos con progreso: recuperar.
  if (!localPopulated && vaultEnv && vaultPopulated) {
    // Si localStorage tiene explícitamente un perfil recién reseteado (existe copia de emergencia de reset
    // posterior o igual a la copia del vault), respetamos el borrado intencional del usuario.
    const emergency = await readEmergencySnapshotAsync(key)
    if (localParsed !== null && emergency && emergency.reason === 'reset' && emergency.ts >= vaultEnv.ts) {
      return false
    }
    safeLocalSet(ls, key, vaultEnv.raw)
    return true
  }

  // Si localStorage tiene datos válidos y el vault no existe o difiere, actualizamos el espejo.
  if (localRaw && localParsed !== null && (!vaultEnv || vaultEnv.raw !== localRaw)) {
    await idbPut(key, makeEnvelope(localRaw))
  }

  return false
}
