import { Points } from '../components/ui.tsx'
import { THEMES, UPGRADES, upgradeCost } from '../lib/rogue.ts'
import { useProfile } from '../store/profile.ts'

export function ShopScreen() {
  const { points, upgrades, themes, theme, buyUpgrade, buyTheme } = useProfile()
  return (
    <div className="page">
      <header className="page-head">
        <h1>Mejoras</h1>
        <Points value={points} big />
      </header>
      <p>Son para siempre y valen en todas las partidas. Cada compra encarece las siguientes.</p>
      <ul className="shop">
        {UPGRADES.map((u) => {
          const level = upgrades[u.id]
          const maxed = level >= u.max
          const cost = upgradeCost(u, upgrades)
          return (
            <li key={u.id} className={level ? 'owned' : ''}>
              <span className="relic-icon" aria-hidden="true">{u.icon}</span>
              <div className="shop-text">
                <h2>{u.name}</h2>
                <p>{u.text}</p>
                <span className="pips" role="img" aria-label={`Nivel ${level} de ${u.max}`}>
                  {Array.from({ length: u.max }, (_, i) => <i key={i} className={i < level ? 'on' : ''} />)}
                </span>
              </div>
              {maxed ? <span className="muted">Al máximo</span> : (
                <button className="btn primary" disabled={points < cost} onClick={() => buyUpgrade(u.id)}
                  aria-label={`${level ? 'Mejorar' : 'Desbloquear'} ${u.name} por ${cost} puntos`}>
                  {level ? 'Mejorar' : 'Desbloquear'} <Points value={cost} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <h2>Tableros</h2>
      <ul className="themes">
        {THEMES.map((t) => {
          const owned = themes.includes(t.id)
          return (
            <li key={t.id}>
              <span className="theme-swatch" style={{ '--board-light': t.light, '--board-dark': t.dark } as React.CSSProperties} />
              <strong>{t.name}</strong>
              <button className="btn" aria-pressed={theme === t.id} disabled={!owned && points < t.cost} onClick={() => buyTheme(t.id)}>
                {theme === t.id ? 'En uso' : owned ? 'Usar' : <Points value={t.cost} />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
