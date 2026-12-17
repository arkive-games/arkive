import { Link, useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Page, Status } from '../components/Shell'
import { useData, type Manifest } from '../lib/data'
import { LANGUAGE_LABELS, type Language } from '../i18n'
export default function About() {
 const { t } = useTranslation()
 const { pathname } = useLocation()
 const { data, error, retry } = useData<Manifest>('manifest.json')
 const history = pathname === '/changelog'
 return <Page title={t(history ? 'changelog' : 'about')}><div className="max-w-3xl space-y-6"><h1 className="text-2xl font-bold">ArcheAge Chronicles</h1><p>{t('aboutText')}</p>{history ? <p className="text-sm text-muted-foreground">{t('historyEmpty')}</p> : !data ? <Status error={error} retry={retry} /> : <><dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-4 text-sm"><dt className="text-muted-foreground">{t('build')}</dt><dd>{data.build}</dd><dt className="text-muted-foreground">{t('language')}</dt><dd className="break-words">{data.locales.map(code => LANGUAGE_LABELS[code as Language]).join(' / ')}</dd><dt className="text-muted-foreground">{t('database')}</dt><dd>{t('count', { count: data.tables.reduce((sum, row) => sum + row.count, 0) })}</dd><dt className="text-muted-foreground">{t('locations')}</dt><dd>{data.markerGroups.reduce((sum, row) => sum + row.count, 0).toLocaleString()}</dd></dl><p className="text-sm text-muted-foreground">{t('mapNote')}</p><Link to="/changelog" className="aa-link">{t('changelog')}</Link></>}<hr className="border-border" /><p className="text-sm leading-relaxed text-muted-foreground">{t('legal')}</p><a className="aa-link text-sm" href="https://arkive.games/#changelog">Arkive / {t('changelog')}</a></div></Page>
}
