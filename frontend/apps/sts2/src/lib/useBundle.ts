import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadBundle, type Bundle } from './data'

export function useBundle() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en-US'
  const [result, setResult] = useState<{ locale: string; bundle: Bundle | null }>()
  useEffect(() => {
    let current = true
    loadBundle(locale).then(
      bundle => { if (current) setResult({ locale, bundle }) },
      () => { if (current) setResult({ locale, bundle: null }) },
    )
    return () => { current = false }
  }, [locale])
  return {
    bundle: result?.locale === locale ? result.bundle : null,
    loadError: result?.locale === locale && !result.bundle ? t('loadError') : null,
  }
}
