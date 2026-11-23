import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ContentPage } from '../../components/ContentPage'
import { useBundle } from '../../lib/useBundle'
import { iconUrl } from '../../lib/urls'
import { cardGridClass, CardTile, NotFound, PageLoading } from '../cards/components'

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-bold tabular-nums">
        {value}
      </div>
    </div>
  )
}

export default function CharacterDetailPage() {
  const { t } = useTranslation()
  const { id } = useParams({ from: '/characters/$id' })

  const { bundle, loadError } = useBundle()

  const character = bundle?.charactersById.get(id)
  const text = bundle && character ? bundle.characterText[character.id] : undefined
  const name = text?.name ?? id

  // The character's own deck, in the order the list page shows cards.
  const cards = bundle && character?.pool
    ? bundle.cards
        .filter((c) => c.pool === character.pool && !c.hiddenInLibrary)
        .sort((a, b) => (bundle.cardText[a.id]?.name ?? a.id).localeCompare(bundle.cardText[b.id]?.name ?? b.id))
    : []

  return (
    <ContentPage active="/characters" title={name} wide
      browsing={{ scope: `character:${id}`, ready: !!character && !loadError }}>
      <Link to="/characters" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />{t('nav.characters')}
      </Link>
      {loadError ? (
        <p role="alert" className="py-8 text-center text-sm text-destructive">{loadError}</p>
      ) : !bundle ? (
        <PageLoading />
      ) : !character?.playable ? (
        <NotFound />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {character.icon ? (
              <img src={iconUrl(character.icon)} alt="" className="size-32 shrink-0 object-contain" />
            ) : null}
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="text-2xl font-bold md:text-3xl">
                {name}
              </h1>
              {text?.description ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {text.description}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t('character.startingHp')} value={character.startingHp} />
            <Stat label={t('character.startingGold')} value={character.startingGold} />
            <Stat label={t('character.maxEnergy')} value={character.maxEnergy} />
            {character.orbSlots > 0 ? (
              <Stat label={t('character.orbSlots')} value={character.orbSlots} />
            ) : character.cardCount ? (
              <Stat label={t('character.cardCount')} value={character.cardCount} />
            ) : null}
          </div>

          {text?.cardsModifierTitle || text?.cardsModifierDescription ? (
            <section className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-1 text-lg font-semibold">{text.cardsModifierTitle ?? t('character.cardsModifier')}</h2>
              {text.cardsModifierDescription ? (
                <p className="text-sm text-muted-foreground">{text.cardsModifierDescription}</p>
              ) : null}
            </section>
          ) : null}

          {cards.length > 0 ? (
            <section>
              <h2 className="text-lg font-semibold">{t('character.cardsModifier')}</h2>
              <Link to="/cards" search={{ deck: character.pool }} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline">
                {t('character.viewCards', { name })}<ArrowRight className="size-4" aria-hidden />
              </Link>
              <div className={cardGridClass}>
                {cards.map((c) => (
                  <CardTile
                    key={c.id}
                    card={c}
                    name={bundle.cardText[c.id]?.name ?? c.id}
                    poolColor={character.color}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </ContentPage>
  )
}
