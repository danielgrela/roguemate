import { useEffect } from 'react'
import { useI18n } from '../lib/useI18n.ts'
import { Sheet } from './ui.tsx'

export function openShortcutsHelp() {
  window.dispatchEvent(new CustomEvent('chessrun:shortcuts'))
}

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <Sheet title={t('keys.title')} onClose={onClose}>
      <div className="keys-groups">
        <section>
          <h3>{t('keys.review')}</h3>
          <dl className="keys-list">
            <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>{t('keys.prevNext')}</dd></div>
            <div><dt><kbd>Home</kbd> <kbd>End</kbd></dt><dd>{t('keys.firstLast')}</dd></div>
            <div><dt><kbd>F</kbd></dt><dd>{t('keys.flip')}</dd></div>
          </dl>
        </section>
        <section>
          <h3>{t('keys.game')}</h3>
          <dl className="keys-list">
            <div><dt><kbd>F</kbd></dt><dd>{t('keys.flip')}</dd></div>
            <div><dt><kbd>Z</kbd></dt><dd>{t('keys.rewind')}</dd></div>
            <div><dt><kbd>H</kbd></dt><dd>{t('keys.hint')}</dd></div>
          </dl>
        </section>
        <section>
          <h3>{t('keys.problems')}</h3>
          <dl className="keys-list">
            <div><dt><kbd>Enter</kbd></dt><dd>{t('keys.nextProblem')}</dd></div>
            <div><dt><kbd>R</kbd></dt><dd>{t('keys.retryProblem')}</dd></div>
            <div><dt><kbd>S</kbd></dt><dd>{t('keys.showSolution')}</dd></div>
          </dl>
        </section>
        <section>
          <h3>{t('keys.global')}</h3>
          <dl className="keys-list">
            <div><dt><kbd>?</kbd></dt><dd>{t('keys.help')}</dd></div>
          </dl>
        </section>
      </div>
      <button className="btn primary" onClick={onClose}>{t('common.close')}</button>
    </Sheet>
  )
}
