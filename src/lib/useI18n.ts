import { useCallback } from 'react'
import { useProfile } from '../store/profile.ts'
import { detectLang, localeOf, translate, type I18nKey, type Lang } from './i18n.ts'

export function useLang(): Lang {
  const saved = useProfile((p) => p.settings.lang)
  return saved ?? detectLang()
}

export function useI18n() {
  const lang = useLang()
  const t = useCallback(
    (key: I18nKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  )
  return { lang, locale: localeOf(lang), t }
}
