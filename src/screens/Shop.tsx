import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { Points } from '../components/ui.tsx'
import { PIECE_SETS, pieceSvg } from '../lib/pieces.ts'
import { MAX_EQUIPPED, THEMES, UPGRADES, upgradeCost, type Upgrade } from '../lib/rogue.ts'
import { formatItemId, QUALITIES, QUALITY_INFO, ROGUE_ITEMS, type RogueQuality } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { useProfile } from '../store/profile.ts'

type Tab = 'loadout' | 'meta' | 'roguelike' | 'themes'
type StatusFilter = 'all' | 'unlocked' | 'locked'

const SCOPE_LABEL = { instant: 'Uso', match: 'Partida', run: 'Run' } as const
const PAGE_SIZE = 36

export function ShopScreen() {
  const {
    points, upgrades, equipped, unlockedRogueItems, themes, theme, pieceSets, pieceSet, darkMode,
    buyUpgrade, toggleEquip, buyTheme, buyPieceSet, setSettings,
  } = useProfile(
    useShallow((p) => ({
      points: p.points,
      upgrades: p.upgrades,
      equipped: p.equipped,
      unlockedRogueItems: p.unlockedRogueItems,
      themes: p.themes,
      theme: p.theme,
      pieceSets: p.pieceSets,
      pieceSet: p.pieceSet,
      darkMode: !!p.settings.darkMode,
      buyUpgrade: p.buyUpgrade,
      toggleEquip: p.toggleEquip,
      buyTheme: p.buyTheme,
      buyPieceSet: p.buyPieceSet,
      setSettings: p.setSettings,
    })),
  )

  const [tab, setTab] = useState<Tab>('loadout')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [qualityFilter, setQualityFilter] = useState<RogueQuality | 'all'>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const loadoutUpgrades = UPGRADES.filter((u) => u.category === 'loadout')
  const metaUpgrades = UPGRADES.filter((u) => u.category === 'meta')
  const slotsFull = equipped.length >= MAX_EQUIPPED
  const unlockedSet = useMemo(() => new Set(unlockedRogueItems), [unlockedRogueItems])

  const filteredRogue = useMemo(() => {
    return ROGUE_ITEMS
      .filter((item) => {
        if (qualityFilter !== 'all' && item.quality !== qualityFilter) return false
        const isUnlocked = unlockedSet.has(item.id)
        if (statusFilter === 'unlocked' && !isUnlocked) return false
        if (statusFilter === 'locked' && isUnlocked) return false
        return true
      })
      .sort((a, b) => a.numId - b.numId)
  }, [qualityFilter, statusFilter, unlockedSet])

  const shownRogue = filteredRogue.slice(0, visibleCount)
  const lockedCount = ROGUE_ITEMS.length - unlockedRogueItems.length

  const changeStatus = (next: StatusFilter) => {
    setStatusFilter(next)
    setVisibleCount(PAGE_SIZE)
  }
  const changeQuality = (next: RogueQuality | 'all') => {
    setQualityFilter(next)
    setVisibleCount(PAGE_SIZE)
  }

  const upgradeStepText = (u: Upgrade, level: number): string => {
    if (u.isCharge) {
      if (u.max === 1) return '1 uso/partida'
      if (level === 0) return `0 → 1 (máx. ${u.max})`
      if (level >= u.max) return `${level} usos/partida`
      return `${level} → ${level + 1}`
    }
    if (u.id === 'heart') return level >= u.max ? `+${level} vidas` : `+${level} → +${level + 1} vidas`
    if (u.id === 'greed') return level >= u.max ? `+${level * 10} % fichas` : `+${level * 10} % → +${(level + 1) * 10} % fichas`
    return u.category === 'loadout' ? 'Equipable' : 'Pasiva'
  }

  const renderUpgrade = (u: Upgrade) => {
    const level = upgrades[u.id]
    const cost = upgradeCost(u, upgrades)
    const isLoadout = u.category === 'loadout'
    const isEquipped = isLoadout && equipped.includes(u.id)
    return (
      <li key={u.id} className={isEquipped ? 'owned equipped' : level ? 'owned' : undefined}>
        <span className="token big"><Icon name={u.icon} size={30} /></span>
        <h2>{u.name}</h2>
        <p>{u.text}</p>
        <span className="upgrade-step">{upgradeStepText(u, level)}</span>
        {u.max > 1 && (
          <span className="pips" role="img" aria-label={`Nivel ${level} de ${u.max}`}>
            {Array.from({ length: u.max }, (_, i) => <i key={i} className={i < level ? 'on' : undefined} />)}
          </span>
        )}
        <div className="shop-actions">
          {level >= u.max ? <span className="done">Máx.</span> : (
            <button className="btn" disabled={points < cost} onClick={() => buyUpgrade(u.id)} aria-label={`Comprar ${u.name} por ${cost} fichas`}>
              <Points value={cost} />
            </button>
          )}
          {isLoadout && level > 0 && (
            <button
              className={isEquipped ? 'btn equip on' : 'btn equip'}
              aria-pressed={isEquipped}
              disabled={!isEquipped && slotsFull}
              onClick={() => toggleEquip(u.id)}
            >
              {isEquipped ? 'Equipada' : 'Equipar'}
            </button>
          )}
        </div>
      </li>
    )
  }

  return (
    <div className="page">
      <div className="title-row">
        <h1 className="huge">Mejoras</h1>
        {tab === 'loadout' && (
          <span className="slot-counter" aria-label={`Equipadas: ${equipped.length} de ${MAX_EQUIPPED}`}>
            Equipadas: <strong>{equipped.length}/{MAX_EQUIPPED}</strong>
          </span>
        )}
        {tab === 'roguelike' && (
          <span className="slot-counter">
            Colección: <strong>{unlockedRogueItems.length}/{ROGUE_ITEMS.length}</strong>
          </span>
        )}
      </div>

      <div className="modes" role="tablist" aria-label="Categorías de mejoras">
        <button role="tab" aria-pressed={tab === 'loadout'} aria-selected={tab === 'loadout'} onClick={() => setTab('loadout')}>Equipables</button>
        <button role="tab" aria-pressed={tab === 'meta'} aria-selected={tab === 'meta'} onClick={() => setTab('meta')}>Pasivas</button>
        <button role="tab" aria-pressed={tab === 'roguelike'} aria-selected={tab === 'roguelike'} onClick={() => setTab('roguelike')}>Roguelike</button>
        <button role="tab" aria-pressed={tab === 'themes'} aria-selected={tab === 'themes'} onClick={() => setTab('themes')}>Tablero</button>
      </div>

      {tab === 'loadout' && (
        <section className="shop-section">
          <p>Hasta {MAX_EQUIPPED} para Partida normal y Escalada.</p>
          <ul className="shop">
            {loadoutUpgrades.map(renderUpgrade)}
          </ul>
        </section>
      )}

      {tab === 'meta' && (
        <section className="shop-section">
          <p>Siempre activas.</p>
          <ul className="shop">
            {metaUpgrades.map(renderUpgrade)}
          </ul>
        </section>
      )}

      {tab === 'roguelike' && (
        <section className="shop-section">
          <p>Desbloquea objetos completando misiones.</p>

          <div className="shop-filters">
            <div className="segmented" role="group" aria-label="Filtrar por estado">
              <button aria-pressed={statusFilter === 'all'} onClick={() => changeStatus('all')}>
                Todos ({ROGUE_ITEMS.length})
              </button>
              <button aria-pressed={statusFilter === 'unlocked'} onClick={() => changeStatus('unlocked')}>
                Desbloqueados ({unlockedRogueItems.length})
              </button>
              <button aria-pressed={statusFilter === 'locked'} onClick={() => changeStatus('locked')}>
                Bloqueados ({lockedCount})
              </button>
            </div>
            <div className="chips" role="group" aria-label="Filtrar por calidad">
              <button aria-pressed={qualityFilter === 'all'} onClick={() => changeQuality('all')}>Todas</button>
              {QUALITIES.map((q) => (
                <button key={q} aria-pressed={qualityFilter === q} onClick={() => changeQuality(q)}>
                  {QUALITY_INFO[q].tag}
                </button>
              ))}
            </div>
          </div>

          {!shownRogue.length ? (
            <p>Sin resultados.</p>
          ) : (
            <>
              <ul className="shop">
                {shownRogue.map((item) => {
                  const unlocked = unlockedSet.has(item.id)
                  const q = QUALITY_INFO[item.quality]
                  const mission = item.mission
                  const openLearn = () => {
                    if (!mission) return
                    go(mission.route, mission.param ? encodeURIComponent(mission.param) : undefined)
                  }
                  return (
                    <li key={item.id} className={unlocked ? 'owned' : 'locked-card'}>
                      <span className="token big sprite-token" style={unlocked ? { borderColor: q.color } : undefined}>
                        {unlocked ? <ItemSprite sprite={item.sprite} size={42} /> : <Icon name="lock" size={28} />}
                      </span>
                      <div className="draft-meta">
                        <span className="id-tag">{formatItemId(item.numId)}</span>
                        <span className="q-badge" style={{ background: q.color }}>{q.tag}</span>
                        <span className="scope-tag">{SCOPE_LABEL[item.scope]}</span>
                      </div>
                      <h2>{item.name}</h2>
                      <p>{item.text}</p>
                      {unlocked ? (
                        <span className="done">En el pool</span>
                      ) : mission ? (
                        <div className="mission-box">
                          <small>{mission.text}</small>
                          <button className="btn equip" onClick={openLearn}>
                            {mission.cta}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {visibleCount < filteredRogue.length && (
                <button className="btn" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                  Ver más ({filteredRogue.length - visibleCount})
                </button>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'themes' && (
        <section className="shop-section">
          <label className="check">
            <input type="checkbox" checked={darkMode} onChange={(e) => setSettings({ darkMode: e.target.checked })} />
            Modo oscuro
          </label>
          <h2>Colores del tablero</h2>
          <ul className="themes">
            {THEMES.map((t) => {
              const owned = themes.includes(t.id)
              return (
                <li key={t.id}>
                  <button aria-pressed={theme === t.id} disabled={!owned && points < t.cost} onClick={() => buyTheme(t.id)}>
                    <span className="swatch" style={{ '--board-light': t.light, '--board-dark': t.dark } as React.CSSProperties} />
                    {t.name}
                    {!owned && <Points value={t.cost} />}
                  </button>
                </li>
              )
            })}
          </ul>
          <h2>Estilos de piezas</h2>
          <ul className="themes">
            {PIECE_SETS.map((ps) => {
              const owned = pieceSets.includes(ps.id)
              return (
                <li key={ps.id}>
                  <button aria-pressed={pieceSet === ps.id} disabled={!owned && points < ps.cost} onClick={() => buyPieceSet(ps.id)}>
                    <span className="piece-swatch" aria-hidden="true">
                      <span className="piece-art" style={{ width: 42, height: 42 }} dangerouslySetInnerHTML={{ __html: pieceSvg('n', 'w', ps.id) }} />
                      <span className="piece-art" style={{ width: 42, height: 42 }} dangerouslySetInnerHTML={{ __html: pieceSvg('q', 'b', ps.id) }} />
                    </span>
                    {ps.name}
                    {!owned && <Points value={ps.cost} />}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
