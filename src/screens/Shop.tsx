import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { itemMeta, ItemToken } from '../components/RogueItem.tsx'
import { Panes, type SectionProps } from '../components/Pager.tsx'
import { Points, Sheet, Tabs } from '../components/ui.tsx'
import { SHOP_TABS, type ShopTab } from '../lib/pages.ts'
import { upgradeLabel } from '../lib/i18n.ts'
import { PIECE_SETS, pieceSvg } from '../lib/pieces.ts'
import { MAX_EQUIPPED, THEMES, UPGRADES, upgradeCost, type Upgrade } from '../lib/rogue.ts'
import { QUALITIES, QUALITY_INFO, ROGUE_ITEMS, type RogueItem } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { useI18n } from '../lib/useI18n.ts'
import { useProfile } from '../store/profile.ts'

function Upgrades() {
  const { lang, t } = useI18n()
  const { points, upgrades, equipped, buyUpgrade, toggleEquip } = useProfile(
    useShallow((p) => ({
      points: p.points, upgrades: p.upgrades, equipped: p.equipped, buyUpgrade: p.buyUpgrade, toggleEquip: p.toggleEquip,
    })),
  )
  const slotsFull = equipped.length >= MAX_EQUIPPED

  const levelText = (u: Upgrade, level: number): string => {
    if (!level) return ''
    if (u.isCharge) return u.max === 1 ? t('shop.usesOne') : t('shop.usesMany', { a: level, b: u.max })
    return u.max > 1 ? t('shop.levelOf', { a: level, b: u.max }) : ''
  }

  const row = (u: Upgrade) => {
    const level = upgrades[u.id]
    const cost = upgradeCost(u, upgrades)
    const isEquipped = equipped.includes(u.id)
    const note = levelText(u, level)
    const label = upgradeLabel(lang, u.id, u.name, u.text)
    return (
      <li key={u.id} className={isEquipped ? 'owned equipped' : level ? 'owned' : undefined}>
        <span className="token"><Icon name={u.icon} size={26} /></span>
        <div>
          <h3>{label.name}</h3>
          <p>{label.text}</p>
          {note && <small>{note}</small>}
        </div>
        <div className="shop-actions">
          {level < u.max ? (
            <button className="btn" disabled={points < cost} onClick={() => buyUpgrade(u.id)} aria-label={`${label.name} (${cost})`}>
              <Points value={cost} />
            </button>
          ) : u.category === 'meta' && <span className="done"><Icon name="check" size={20} />{t('shop.active')}</span>}
          {u.category === 'loadout' && level > 0 && (
            <label className="check">
              <input type="checkbox" checked={isEquipped} disabled={!isEquipped && slotsFull} onChange={() => toggleEquip(u.id)} aria-label={label.name} />
              {t('shop.equip')}
            </label>
          )}
        </div>
      </li>
    )
  }

  return (
    <>
      <section className="shop-section">
        <div className="title-row">
          <h2>{t('shop.forGame')}</h2>
          <span>{t('shop.equipped', { a: equipped.length, b: MAX_EQUIPPED })}</span>
        </div>
        <ul className="shop">{UPGRADES.filter((u) => u.category === 'loadout').map(row)}</ul>
      </section>
      <section className="shop-section">
        <h2>{t('shop.alwaysOn')}</h2>
        <ul className="shop">{UPGRADES.filter((u) => u.category === 'meta').map(row)}</ul>
      </section>
    </>
  )
}

const ITEMS = [...ROGUE_ITEMS].sort((a, b) => a.numId - b.numId)

function ItemDetail({ item, unlocked, onClose }: { item: RogueItem; unlocked: boolean; onClose: () => void }) {
  const { mission } = item
  return (
    <Sheet title={item.name} onClose={onClose}>
      <div className="item-detail">
        <ItemToken id={item.id} size={72} />
        <p><strong>{item.text}</strong><br />{itemMeta(item)}.</p>
      </div>
      {unlocked ? (
        <p>Ya puede salirte en Roguelike.</p>
      ) : mission && (
        <>
          <p>Para conseguirlo: {mission.text}</p>
          <button className="btn primary" onClick={() => go(mission.route, mission.param ? encodeURIComponent(mission.param) : undefined)}>{mission.cta}</button>
        </>
      )}
      <button className="btn" onClick={onClose}>Cerrar</button>
    </Sheet>
  )
}

function Collection() {
  const unlockedRogueItems = useProfile((p) => p.unlockedRogueItems)
  const unlocked = useMemo(() => new Set(unlockedRogueItems), [unlockedRogueItems])
  const [status, setStatus] = useState('all')
  const [quality, setQuality] = useState('all')
  const [open, setOpen] = useState<RogueItem | null>(null)
  const shown = ITEMS.filter((i) =>
    (quality === 'all' || i.quality === Number(quality)) && (status === 'all' || unlocked.has(i.id) === (status === 'unlocked')))

  return (
    <section className="shop-section">
      <p>Pueden aparecer en el modo Roguelike. Toca uno para ver qué hace o cómo conseguirlo.</p>
      <div className="filters">
        <select aria-label="Mostrar" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Todos ({ITEMS.length})</option>
          <option value="unlocked">Conseguidos ({unlocked.size})</option>
          <option value="locked">Por conseguir ({ITEMS.length - unlocked.size})</option>
        </select>
        <select aria-label="Calidad" value={quality} onChange={(e) => setQuality(e.target.value)}>
          <option value="all">Cualquier calidad</option>
          {QUALITIES.map((q) => <option key={q} value={q}>{QUALITY_INFO[q].tag}</option>)}
        </select>
      </div>
      {!shown.length && <p>Ningún objeto con ese filtro.</p>}
      <ul className="collection">
        {shown.map((item) => {
          const has = unlocked.has(item.id)
          return (
            <li key={item.id}>
              <button
                className={has ? undefined : 'locked'}
                style={has ? { borderColor: QUALITY_INFO[item.quality].color } : undefined}
                aria-label={has ? item.name : `${item.name}, por conseguir`}
                title={item.name}
                onClick={() => setOpen(item)}
              >
                <ItemSprite sprite={item.sprite} size={72} />
              </button>
            </li>
          )
        })}
      </ul>
      {open && <ItemDetail item={open} unlocked={unlocked.has(open.id)} onClose={() => setOpen(null)} />}
    </section>
  )
}

function BoardStyles() {
  const { points, themes, theme, pieceSets, pieceSet, buyTheme, buyPieceSet } = useProfile(
    useShallow((p) => ({
      points: p.points, themes: p.themes, theme: p.theme, pieceSets: p.pieceSets, pieceSet: p.pieceSet,
      buyTheme: p.buyTheme, buyPieceSet: p.buyPieceSet,
    })),
  )
  return (
    <>
      <section className="shop-section">
        <h2>Colores</h2>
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
      </section>
      <section className="shop-section">
        <h2>Piezas</h2>
        <ul className="themes">
          {PIECE_SETS.map((ps) => {
            const owned = pieceSets.includes(ps.id)
            return (
              <li key={ps.id}>
                <button aria-pressed={pieceSet === ps.id} disabled={!owned && points < ps.cost} onClick={() => buyPieceSet(ps.id)}>
                  <span className="swatch pieces" aria-hidden="true">
                    <span className="piece-art" dangerouslySetInnerHTML={{ __html: pieceSvg('n', 'w', ps.id) }} />
                    <span className="piece-art" dangerouslySetInnerHTML={{ __html: pieceSvg('q', 'b', ps.id) }} />
                  </span>
                  {ps.name}
                  {!owned && <Points value={ps.cost} />}
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}

export function ShopScreen({ panes, onTab }: SectionProps<ShopTab>) {
  const { t } = useI18n()
  const shopTabs = SHOP_TABS.map(([id]) => [id, t(`tab.${id}` as const)] as const)
  return (
    <Panes panes={panes}>
      {(tab) => (
        <div className="page">
          <Tabs label={t('nav.shop')} tabs={shopTabs} value={tab} onChange={onTab} />
          <h1 className="sr-only">{t('nav.shop')}</h1>
          {tab === 'upgrades' ? <Upgrades /> : tab === 'items' ? <Collection /> : <BoardStyles />}
        </div>
      )}
    </Panes>
  )
}
