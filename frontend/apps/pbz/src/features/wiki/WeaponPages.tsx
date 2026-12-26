import { useWikiQuery, useWikiFilters, useExpandedLevels } from './memory'
import { useMemo } from 'react'
import { useParams } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ContentPage } from '../../components/ContentPage'
import { RARITIES } from '../../lib/wiki'
import { patchGuide } from './patchGuides'
import {
  Cost, DetailHeader, ListControls, filterByQuery, optionsOf, PageState, Prose, Row, Section, Tag, Tile, TileGrid,
  PatchGuide, useItemNames, useWiki,
} from './shared'

type Kind = 'weapons' | 'phantomEdges'
const ROUTE = { weapons: '/weapons', phantomEdges: '/phantom-edges' } as const
const TYPE_LABELS = { weapons: 'weaponType', phantomEdges: 'edgeType' } as const

export function WeaponListPage({ kind }: { kind: Kind }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage
  const { data, labels, error } = useWiki(kind)
  const [query, setQuery] = useWikiQuery(kind)
  const [types, setTypes] = useWikiFilters(kind, 'types')
  const [rarities, setRarities] = useWikiFilters(kind, 'rarities')

  const rows = useMemo(() => {
    const scoped = (data?.rows ?? []).filter((w) =>
      (!types.length || types.includes(w.type))
      && (!rarities.length || rarities.includes(w.rarity)),
    )
    return filterByQuery(scoped, query, (w) => [
      { text: data?.text[w.id]?.name ?? w.id, weight: 1 },
      { text: patchGuide(`${kind}:${w.id}`, locale)?.title, weight: 0.7 },
      ...(data?.text[w.id]?.moves ?? []).map(([text]) => ({ text, weight: 0.7 })),
      ...(data?.text[w.id]?.soul ?? []).map(([text]) => ({ text, weight: 0.7 })),
    ])
  }, [data, types, rarities, query, kind, locale])

  const title = labels?.section[kind] ?? t(`nav.${kind}`)
  return (
    <ContentPage browsing={{ scope: kind, ready: !!data && !!labels, resultsKey: JSON.stringify([query, types, rarities]) }} active={ROUTE[kind]} title={title} heading wide>
      <PageState error={error} loading={!data || !labels} />
      {data && labels ? (
        <>
          <ListControls
            placeholder={t('wiki.moveSearch')}
            query={query}
            onQuery={setQuery}
            count={rows.length}
            groups={[
              { label: t('wiki.type'), options: optionsOf(data.rows.map((w) => w.type), labels[TYPE_LABELS[kind]]), selected: types, onChange: setTypes },
              { label: t('wiki.rarity'), options: optionsOf(RARITIES.filter((r) => data.rows.some((w) => w.rarity === r)), labels.rarity), selected: rarities, onChange: setRarities },
            ]}
          />
          <TileGrid>
            {rows.map((w) => (
              <Tile
                key={w.id}
                to={`${ROUTE[kind]}/$id`}
                params={{ id: w.id }}
                icon={w.icon}
                name={data.text[w.id]?.name ?? w.id}
                sub={labels[TYPE_LABELS[kind]][w.type]}
                rarity={w.rarity}
              />
            ))}
          </TileGrid>
        </>
      ) : null}
    </ContentPage>
  )
}

export function WeaponDetailPage({ kind }: { kind: Kind }) {
  const { t } = useTranslation()
  const { id } = useParams({ strict: false }) as { id: string }
  const { data, labels, error } = useWiki(kind)
  const names = useItemNames()
  const [showAll, setShowAll] = useExpandedLevels(kind, id)

  const weapon = data?.byId.get(id)
  const text = weapon ? data?.text[weapon.id] : undefined
  const name = text?.name ?? id
  const levels = weapon?.levels ?? []
  const shown = showAll ? levels : levels.slice(0, 10)
  const totalDust = levels.reduce((sum, [, dust]) => sum + dust, 0)

  return (
    <ContentPage active={ROUTE[kind]} title={name} browsing={{ scope: `${kind}:${id}`, ready: !!weapon && !!labels }}>
      <PageState error={error} loading={!data || !labels} missing={!!data && !weapon} />
      {weapon && labels ? (
        <div className="flex flex-col gap-4">
          <DetailHeader
            image={weapon.icon || weapon.render}
            name={name}
            tags={<>
              <Tag rarity={weapon.rarity}>{labels.rarity[weapon.rarity]}</Tag>
              <Tag>{labels[TYPE_LABELS[kind]][weapon.type]}</Tag>
            </>}
          >
            <Prose text={text?.flavor} muted />
          </DetailHeader>
          <PatchGuide entry={`${kind}:${weapon.id}`} prompts={labels.prompt} />

          <div className="grid gap-4 md:grid-cols-2">
            <Section title={t('wiki.description')}>
              <Prose text={text?.desc} prompts={labels.prompt} />
              {text?.intro ? <div className="mt-2"><Prose text={text.intro} muted /></div> : null}
            </Section>
            {weapon.stats.length ? (
              <Section title={t('wiki.baseStats')}>
                {weapon.stats.map((value, i) => (
                  <Row key={i} label={text?.stats?.[i] ?? i}>{value}</Row>
                ))}
              </Section>
            ) : null}
          </div>

          {text?.moves?.length ? (
            <Section title={t('wiki.moves')}>
              <div className="flex flex-col gap-3">
                {text.moves.map(([title, desc], i) => (
                  <div key={i}>
                    {title ? <div className="mb-1 text-sm font-semibold">{title}</div> : null}
                    <Prose text={desc} prompts={labels.prompt} />
                  </div>
                ))}
              </div>
            </Section>
          ) : null}

          {weapon.soul || text?.soul?.length ? (
            <Section title={labels.section.soulTemper}>
              <div className="flex flex-col gap-3">
                {text?.soul?.map(([title, desc], i) => (
                  <div key={i}>
                    {title ? <div className="mb-1 text-sm font-semibold">{title}</div> : null}
                    <Prose text={desc} prompts={labels.prompt} />
                  </div>
                ))}
                {weapon.soul ? (
                  <Row label={t('wiki.cost')}><Cost dust={weapon.soul.dust} materials={weapon.soul.materials} names={names} /></Row>
                ) : null}
              </div>
            </Section>
          ) : null}

          {levels.length ? (
            <Section title={t('wiki.upgrades', { count: levels.length, dust: totalDust.toLocaleString() })}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-1.5 pr-3 font-normal">{t('wiki.level')}</th>
                      <th className="py-1.5 pr-3 font-normal">{labels.section.attack}</th>
                      <th className="py-1.5 text-right font-normal">{t('wiki.cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(([mult, dust, materials], i) => (
                      <tr key={i} className="border-b border-border last:border-b-0">
                        <td className="py-1.5 pr-3 tabular-nums">+{i + 1}</td>
                        <td className="py-1.5 pr-3 tabular-nums">×{mult}</td>
                        <td className="py-1.5 text-right"><Cost dust={dust} materials={materials} names={names} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {levels.length > shown.length || showAll ? (
                <button type="button" className="mt-2 text-sm text-primary hover:underline" onClick={() => setShowAll(!showAll)}>
                  {showAll ? t('wiki.showLess') : t('wiki.showAll', { count: levels.length })}
                </button>
              ) : null}
            </Section>
          ) : null}
        </div>
      ) : null}
    </ContentPage>
  )
}
