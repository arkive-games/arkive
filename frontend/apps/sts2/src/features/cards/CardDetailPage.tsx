import { Link, useParams, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { ContentPage } from '../../components/ContentPage'
import { cardTextToPlain } from '../../lib/cardText'
import { energyCost } from '../../lib/data'
import { useBundle } from '../../lib/useBundle'
import { canPreviewUpgrade, CardArt, CardDescription, CharacterBadge, CostBadge, NotFound, PageLoading, useCardLabels, usePoolColors } from './components'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-b-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="min-w-0 break-words text-right text-sm font-medium">{children}</dd>
  </div>
}

export default function CardDetailPage() {
  const { t, i18n } = useTranslation()
  const { id } = useParams({ from: '/cards/$id' })
  const { deck } = useSearch({ from: '/cards/$id' })
  const { bundle, loadError } = useBundle()
  const card = bundle?.cardsById.get(id)
  const name = bundle?.cardText[id]?.name ?? id
  const colors = usePoolColors(bundle)
  const labels = useCardLabels(bundle)
  const character = bundle?.characters.find(c => c.playable && c.pool && c.pool === card?.pool)
  const color = card?.pool ? colors[card.pool] : undefined
  const upgradable = card && canPreviewUpgrade(card)
  const unlock = card?.unlock
  const timelineUnlock = unlock && 'epoch' in unlock ? unlock : undefined
  const epochText = bundle?.cardText[id]?.unlock
  const score = timelineUnlock?.epoch.score?.toLocaleString(i18n.resolvedLanguage)

  return (
    <ContentPage active="/cards" title={name} browsing={{ scope: `card:${id}`, ready: !!card }}>
      <Link to="/cards" search={{ deck }} className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />{t('nav.cards')}
      </Link>
      {loadError ? (
        <p role="alert" className="py-8 text-center text-sm text-destructive">{loadError}</p>
      ) : !bundle ? <PageLoading /> : !card ? <NotFound /> : (
        <article>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <CostBadge cost={energyCost(card)} className="size-9 text-base" />
            {card.starCost !== undefined && card.starCost !== -1 && <CostBadge star cost={card.starCost} />}
            <h1 className="min-w-0 break-words text-2xl font-bold md:text-3xl">{name}</h1>
          </div>
          <div className="grid items-start gap-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-border bg-muted">
              {color && <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundColor: color }} />}
              <CardArt card={card} className="relative h-full w-full p-4" />
            </div>
            <div className="min-w-0 space-y-6">
              {(bundle.cardText[id]?.description || !!card.keywords?.length) && (
                <section className="space-y-3 border-b border-border pb-5">
                  <h2 className="text-lg font-semibold">{t('card.description')}</h2>
                  <div className={upgradable ? 'grid gap-3 sm:grid-cols-2' : undefined}>
                    <div className="spire-effect space-y-2 rounded-lg border p-3">
                      {upgradable && <h3 className="text-xs font-semibold">{t('card.base')}</h3>}
                      <CardDescription card={card} bundle={bundle} />
                    </div>
                    {upgradable && <div className="spire-effect space-y-2 rounded-lg border p-3">
                      <h3 className="text-xs font-semibold" data-spire-color="green">{t('card.upgraded')}</h3>
                      {card.upgrade && card.upgrade.cost !== energyCost(card) &&
                        <CostBadge cost={card.upgrade.cost} highlight />}
                      <CardDescription card={card} bundle={bundle} upgraded />
                    </div>}
                  </div>
                </section>
              )}
              <section className="space-y-2 border-b border-border pb-5">
                <h2 className="text-lg font-semibold">{t('card.unlock.title')}</h2>
                {timelineUnlock && epochText && (
                  <p className="text-sm font-semibold">{t(`card.unlock.${timelineUnlock.kind}`, { name: epochText.name })}</p>
                )}
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {score !== undefined ? t('card.unlock.score', { score })
                    : epochText?.description ? cardTextToPlain(epochText.description, undefined)
                      : !unlock || timelineUnlock ? t('card.unlock.unknown') : t(`card.unlock.${unlock.kind}`)}
                </p>
              </section>
              <section>
                <h2 className="text-lg font-semibold">{t('card.values')}</h2>
                <dl>
                  <Row label={t('card.type')}>{labels.category(card.type)}</Row>
                  <Row label={t('card.rarity')}>{labels.category(card.rarity)}</Row>
                  <Row label={t('card.target')}>{labels.category(card.target)}</Row>
                  <Row label={t('card.cost')}>{labels.cost(energyCost(card))}</Row>
                  {card.pool && <Row label={t('card.pool')}>{character ? (
                    <Link to="/characters/$id" params={{ id: character.id }} className="hover:underline">
                      <CharacterBadge character={character} name={bundle.characterText[character.id]?.name ?? character.id} />
                    </Link>
                  ) : labels.pool(card.pool)}</Row>}
                </dl>
              </section>
              {!!card.keywords?.length && <section className="space-y-3">
                <h2 className="text-lg font-semibold">{t('card.keywords')}</h2>
                <dl className="space-y-3">
                  {card.keywords.map(keyword => {
                    const text = bundle.keywordText[keyword.toUpperCase()]
                    return <div key={keyword} className="text-sm">
                      <dt className="font-semibold">{text?.name ?? keyword}</dt>
                      {text?.description && <dd className="text-muted-foreground">{text.description}</dd>}
                    </div>
                  })}
                </dl>
              </section>}
            </div>
          </div>
        </article>
      )}
    </ContentPage>
  )
}
