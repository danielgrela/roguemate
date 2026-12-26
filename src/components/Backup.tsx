import { useI18n } from '../lib/useI18n.ts'
import { postponeBackup, restoreBackup, saveBackup, useBackupDue } from '../store/backup.ts'

/** Safari en iPhone y iPad (que se presenta como un Mac táctil), abierto como web y no desde la pantalla de inicio. */
const inIosBrowser = () =>
  (/iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)) &&
  !matchMedia('(display-mode: standalone)').matches

export function RestoreButton({ className, label, onResult }: { className: string; label: string; onResult: (ok: boolean) => void }) {
  const load = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    // Sin vaciarlo, elegir otra vez el mismo archivo no avisaría del cambio.
    input.value = ''
    if (!file) return
    onResult(await restoreBackup(file).then(() => true, () => false))
  }
  return (
    <label className={className}>{label}
      <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.currentTarget)} />
    </label>
  )
}

/** Tras unas cuantas partidas, y luego una vez al mes, propone guardar una copia fuera del dispositivo. */
export function BackupReminder() {
  const { t } = useI18n()
  if (!useBackupDue()) return null
  return (
    <aside className="backup-reminder">
      <p>{t('backup.reminder')} {inIosBrowser() && t('backup.ios')}</p>
      <div className="row">
        <button className="btn" onClick={() => void saveBackup()}>{t('profile.export')}</button>
        <button className="btn" onClick={postponeBackup}>{t('backup.later')}</button>
      </div>
    </aside>
  )
}
