import { useState } from 'react'
import { useGame } from '../store/game.ts'
import { exportProfile, useProfile } from '../store/profile.ts'

export function SettingsScreen() {
  const { settings, setSettings, restore, reset } = useProfile()
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportProfile()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `roguemate-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  const load = async (file?: File) => {
    if (!file) return
    try {
      restore(JSON.parse(await file.text()))
      setMessage('Progreso restaurado.')
    } catch {
      setMessage('Ese archivo no es una copia de RogueMate.')
    }
  }

  return (
    <div className="page narrow">
      <h1>Ajustes</h1>
      <label className="check">
        <input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} />
        <span>Sonido</span>
      </label>
      <fieldset className="field">
        <legend>Profundidad del análisis</legend>
        <div className="segmented">
          {([[12, 'Rápido'], [16, 'Normal'], [20, 'A fondo']] as const).map(([d, label]) => (
            <button key={d} aria-pressed={settings.reviewDepth === d} onClick={() => setSettings({ reviewDepth: d })}>{label}</button>
          ))}
        </div>
      </fieldset>
      <h2>Tu progreso</h2>
      <p>Todo se guarda en este dispositivo. Haz una copia si vas a cambiar de navegador o de móvil.</p>
      <div className="actions">
        <button className="btn" onClick={download}>Guardar copia</button>
        <label className="btn">Restaurar copia
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.target.files?.[0])} />
        </label>
      </div>
      <p role="status">{message}</p>
      {confirm ? (
        <div className="alert">
          <p>Perderás puntos, mejoras y partidas. No se puede deshacer.</p>
          <div className="actions">
            <button className="btn danger" onClick={() => { useGame.getState().close(); reset() }}>Sí, borrar todo</button>
            <button className="btn" onClick={() => setConfirm(false)}>Cancelar</button>
          </div>
        </div>
      ) : <button className="btn quiet" onClick={() => setConfirm(true)}>Borrar todo el progreso</button>}
    </div>
  )
}
