import { useAuth } from '@gamemap/auth'
import copy from './clearProgressLocale.json'

export function CloudClearNotice() {
  const { user } = useAuth()
  if (!user) return null
  const lang = document.documentElement.lang
  const message = copy[lang as keyof typeof copy] ?? copy[lang.split('-')[0] as keyof typeof copy] ?? copy.en
  return <span className="block">{message}</span>
}
