import { useEffect, useState } from 'react'
import { FilterChip, useDocumentTitle } from '@gamemap/ui'
import { useTranslation } from 'react-i18next'
import { ContentPage } from '../../components/ContentPage'
import { dataUrl } from '../../lib/urls'
import { useContextState } from '../catalog/memory'

const types = ['basic', 'advanced', 'fool'] as const
type ByType<T> = Record<typeof types[number], T>
type Fusion = {
  chance: number
  levels: { level: number; total: number; dayOffset: number; rate: number; essence: number; cash: number }[]
  names: ByType<string[]>
  rows: ({ total: number; rare: number } & ByType<{ xp: [number, number]; factors: number; cash: number }>)[]
}

const panel = 'overflow-x-auto rounded-xl border border-border bg-card'
const grid = 'w-full text-center text-xs tabular-nums sm:text-sm [&_thead]:bg-muted/60 [&_th]:py-2.5 [&_td]:py-2 [&_tbody_tr]:border-t [&_tbody_tr]:border-border/70 [&_tbody_tr:hover]:bg-accent/60'

export default function FusionPage() {
  const { t } = useTranslation()
  const [data, setData] = useState<Fusion | null>()
  const [blessed, setBlessed] = useContextState('fusion', 'blessed', false)
  const [levels, setLevels] = useContextState('fusion', 'levels', false)
  useDocumentTitle(`${t('fusion.desc')} - ${t('siteTitle')}`)

  useEffect(() => {
    const controller = new AbortController()
    fetch(dataUrl('relics/fusion.json'), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.statusText)
        const result: Fusion = await response.json()
        if (!result.rows?.length || !result.names || !result.rows[0].basic?.xp || !result.levels?.length) throw new Error('Invalid fusion data')
        setData(result)
      })
      .catch(() => { if (!controller.signal.aborted) setData(null) })
    return () => controller.abort()
  }, [])

  return (
    <ContentPage active="/fusion" title={t('fusion.title')} wide browsing={{ scope: 'fusion', ready: !!data }}>
      {!data ? <p role="status">{t(data === null ? 'fusion.error' : 'common.loading')}</p> : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-lg font-bold">{t('fusion.desc')}</h1>
            <div className="flex gap-2">
              <FilterChip variant="accent" active={!levels} onClick={() => setLevels(false)}>{t('fusion.materials')}</FilterChip>
              <FilterChip variant="accent" active={levels} onClick={() => setLevels(true)}>{t('fusion.levels')}</FilterChip>
            </div>
          </div>
          {levels ? (
            <div className="space-y-3">
              {data.levels.filter(row => row.dayOffset > 0).map(row => (
                <p key={row.level} className="text-muted-foreground">{t('fusion.delay', { days: row.dayOffset, level: row.level })}</p>
              ))}
              <div className="grid items-start gap-4 xl:grid-cols-[1.25fr_1fr]">
                {(['levels', 'replace'] as const).map(section => (
                  <div key={section} className={panel}>
                    <table className={grid}>
                      <caption className="p-3 text-left text-base font-semibold">{t(`fusion.${section}`)}</caption>
                      <thead><tr>
                        {(section === 'levels' ? ['level', 'required', 'totalXp', 'rate'] : ['level', 'essence', 'money']).map(key =>
                          <th scope="col" key={key}>{t(`fusion.${key}`)}</th>)}
                      </tr></thead>
                      <tbody>{data.levels.map((row, index) => (
                        <tr key={row.level}>
                          <th scope="row" className="bg-muted/30">{row.level}</th>
                          {section === 'levels' ? <>
                            <td>{row.total - (data.levels[index - 1]?.total ?? 0)}</td>
                            <td className="font-semibold text-primary">{row.total}</td>
                            <td>{Number((row.rate * 100).toFixed(2))}%</td>
                          </> : <>
                            <td>{row.essence}</td><td>{row.cash / 10000}</td>
                          </>}
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ))}
              </div>
              <p className="text-muted-foreground">{t('fusion.unit')}</p>
            </div>
          ) : <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">{t('fusion.hint')} {t('fusion.unit')}</p>
            <div className="flex gap-2">
              <FilterChip variant="accent" active={!blessed} onClick={() => setBlessed(false)}>{t('fusion.preview')}</FilterChip>
              <FilterChip variant="accent" active={blessed} onClick={() => setBlessed(true)}>{t('fusion.blessed')}</FilterChip>
            </div>
          </div>
          {types.map(key => (
            <div key={key} className={panel}>
              <table className={grid}>
                <caption className="p-3 text-left font-semibold">
                  <span className="mr-3 text-base">{t(`fusion.${key}`)}</span>
                  <span className="font-normal text-muted-foreground">{t(blessed ? 'fusion.blessed' : 'fusion.preview')}</span>
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t('fusion.slots')}</th>
                    <th scope="col" className="w-1/4 py-1">
                      {t('fusion.mutation')}
                      <span className="block text-balance font-normal">{key !== 'fool' && `${t(`fusion.${key}Label`)}=`}<span className="inline-block">{t(`fusion.${key}`)}</span></span>
                    </th>
                    {['others', 'xp', 'factors', 'money'].map(label => (
                      <th key={label} scope="col">{t(`fusion.${label}`)}</th>
                    ))}
                  </tr>
                </thead>
                {[...new Set(data.rows.map(row => row.total))].map(total => (
                  <tbody key={total} className="border-t border-border">
                    {data.rows.filter(row => row.total === total).map(row => (
                      <tr key={row.rare}>
                        {row.rare === 0 && <>
                          <th scope="rowgroup" rowSpan={total} className="bg-muted/40 font-semibold">{t(`fusion.slotNames.${total}`)}</th>
                          <td rowSpan={total} className="border-x border-border bg-muted/20">{t(`fusion.${key}Label`)}+</td>
                        </>}
                        <td>{t([`fusion.mixes.${total - 3}.${row.rare}`, 'fusion.mix'], { rare: row.rare, normal: total - row.rare - 1 })}</td>
                        <td className="font-semibold text-primary">{row[key].xp[blessed ? 1 : 0]}</td>
                        <td>{row[key].factors}</td>
                        <td>{row[key].cash / 10000}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          ))}
          <p>{t('fusion.rule', { chance: data.chance })}</p>
          <h2 className="font-semibold">{t('fusion.groups')}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {types.map(key => <div className="contents" key={key}>
              <dt className="font-medium">{t(`fusion.${key}`)}</dt>
              <dd>{data.names[key].join(' / ')}</dd>
            </div>)}
          </dl>
          <p className="text-muted-foreground">{t('fusion.unlock')}</p>
          </>}
        </div>
      )}
    </ContentPage>
  )
}
