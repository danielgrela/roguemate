import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { rivalTierForElo } from '../lib/rivals.ts'
import { Piece } from './ui.tsx'

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0')

function dayName(date: number) {
  const day = new Date(date)
  const now = new Date()
  if (day.toDateString() === now.toDateString()) return 'hoy'
  const year = day.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return day.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year })
}

/** Dos o tres niveles redondos dentro del rango. */
function gridLevels(min: number, max: number) {
  const step = [25, 50, 100, 200, 500].find((s) => Math.floor(max / s) - Math.ceil(min / s) < 3) ?? 1000
  const first = Math.ceil(min / step) * step
  return Array.from({ length: Math.floor((max - first) / step) + 1 }, (_, i) => first + i * step)
}

export function EloChart({ history, current, pace }: { history: { date: number; elo: number }[]; current: number; pace: string }) {
  const [picked, setPicked] = useState<number>()
  if (history.length < 2) return <p>Aquí verás cómo cambia tu ELO {pace}.</p>

  const last = history.length - 1
  // Al cambiar de ritmo, el nuevo historial puede ser más corto que el punto elegido.
  const index = picked === undefined ? undefined : Math.min(picked, last)
  const values = history.map((p) => p.elo)
  const lowest = Math.min(...values)
  const highest = Math.max(...values)
  // El margen evita que un par de puntos de diferencia parezcan un desplome.
  const margin = Math.max(20, (highest - lowest) * 0.15)
  const min = lowest - margin
  const max = highest + margin
  const x = (i: number) => (i / last) * 100
  const y = (elo: number) => 100 - ((elo - min) / (max - min)) * 100
  const at = (i: number) => ({ left: `${x(i)}%`, top: `${y(values[i])}%` })
  const line = values.map((elo, i) => `${x(i)},${y(elo)}`).join(' ')
  const peak = values.lastIndexOf(highest)
  // Pegado al final, el máximo quedaría debajo de la pieza.
  const showPeak = x(peak) < 85

  const gain = values[last] - values[0]
  const start = dayName(history[0].date)
  const since = start === 'hoy' ? 'hoy' : `desde el ${start}`

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setPicked(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))))
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const from = index ?? last
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last }[e.key]
    if (to === undefined) return
    e.preventDefault()
    setPicked(Math.max(0, Math.min(last, to)))
  }

  return (
    <div className="elo-chart">
      <p className="elo-readout">
        {index === undefined
          ? <><strong>{signed(gain)}</strong> {since}</>
          : <><strong>{values[index]}</strong> {dayName(history[index].date)}{index > 0 && ` (${signed(values[index] - values[index - 1])})`}</>}
      </p>
      <div
        className="elo-plot"
        data-no-swipe
        role="slider"
        tabIndex={0}
        aria-label={`Evolución de tu ELO ${pace}: ${signed(gain)} ${since}. Ahora: ${current}`}
        aria-valuemin={lowest}
        aria-valuemax={highest}
        aria-valuenow={values[index ?? last]}
        aria-valuetext={`${values[index ?? last]} ELO, ${dayName(history[index ?? last].date)}`}
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={() => setPicked(undefined)}
        onPointerCancel={() => setPicked(undefined)}
        onBlur={() => setPicked(undefined)}
        onKeyDown={onKeyDown}
      >
        {gridLevels(min, max).map((elo) => <span key={elo} className="elo-level" style={{ top: `${y(elo)}%` }}>{elo}</span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`0,100 ${line} 100,100`} />
          <polyline points={line} />
        </svg>
        {index !== undefined && <i className="elo-cursor" style={{ left: `${x(index)}%` }} />}
        {showPeak && (
          <span className={x(peak) > 50 ? 'elo-peak before' : 'elo-peak'} style={at(peak)}>{index === undefined && <b>Máx. {highest}</b>}</span>
        )}
        {index !== undefined && <i className="elo-point" style={at(index)} />}
        <span className="elo-now" style={at(last)}><Piece type={rivalTierForElo(current).piece} color="w" size={34} /></span>
      </div>
    </div>
  )
}
