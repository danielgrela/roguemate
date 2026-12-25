export function EloChart({ history, current, pace }: { history: { date: number; elo: number }[]; current: number; pace: string }) {
  if (history.length < 2) return <p>Aquí verás cómo cambia tu ELO {pace}.</p>
  const values = history.map((p) => p.elo)
  const min = Math.min(...values) - 25
  const span = Math.max(...values) + 25 - min
  const coords = values.map((elo, i) => `${(i / (values.length - 1)) * 100},${100 - ((elo - min) / span) * 100}`).join(' ')
  return (
    <svg className="elo-chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Evolución de tu ELO ${pace}. Ahora: ${current}`}>
      <polyline points={coords} />
    </svg>
  )
}
