import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useGame } from './game.ts'
import { exportProfile, useProfile } from './profile.ts'

const REMIND_AFTER_MS = 30 * 24 * 60 * 60_000

/** Va aparte del perfil para que restaurar un archivo viejo no cambie cuándo se guardó la última copia de aquí. */
export const useBackup = create<{ savedAt: number; remindedAt: number }>()(
  persist(() => ({ savedAt: 0, remindedAt: 0 }), { name: 'chessrun-backup' }),
)

/** Hay progreso que dolería perder y hace un mes que no se guarda ni se pospone. */
export function useBackupDue(): boolean {
  const waiting = useBackup((b) => Date.now() - Math.max(b.savedAt, b.remindedAt) > REMIND_AFTER_MS)
  const worthIt = useProfile((p) => p.games.filter((g) => g.mode !== 'imported').length >= 3 || p.problems.attempts >= 20)
  return waiting && worthIt
}

export const postponeBackup = () => useBackup.setState({ remindedAt: Date.now() })

/** En el móvil abre el menú de compartir, para mandarse la copia fuera del dispositivo; si no se puede, la descarga. */
export async function saveBackup(): Promise<boolean> {
  const name = `chessrun-${new Date().toISOString().slice(0, 10)}.json`
  const file = new File([exportProfile()], name, { type: 'application/json' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      useBackup.setState({ savedAt: Date.now() })
      return true
    } catch (e) {
      // Cerrar el menú no es guardar; cualquier otro fallo pasa a la descarga.
      if (e instanceof DOMException && e.name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
  useBackup.setState({ savedAt: Date.now() })
  return true
}

/** Lanza un error, sin tocar el progreso, si el archivo no es una copia. */
export async function restoreBackup(file: File): Promise<void> {
  const data: unknown = JSON.parse(await file.text())
  useProfile.getState().restore(data)
  useGame.getState().close()
}
