import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { CatalogSearchInput } from '@gamemap/ui'
import { useMemoryState } from '@gamemap/state-memory'
import { ContentPage } from '../../components/ContentPage'
import { useBundle } from '../../lib/useBundle'
import { getGameVersion } from '../../lib/urls'
import { CardFilters, CardTile, PageLoading, cardGridClass, usePoolColors } from './components'
import { EMPTY_FILTER, useFilteredCards, type CardFilter } from './useFilteredCards'
import { cardFacetsRecord, cardQueryRecord } from './memory'

export default function CardListPage() {
  const { t } = useTranslation()
  const { bundle, loadError } = useBundle()
  const { deck } = useSearch({ from: '/cards' })
  const navigate = useNavigate({ from: '/cards' })
  const [facets, setFacets] = useMemoryState(cardFacetsRecord)
  const [query, setQuery] = useMemoryState(cardQueryRecord)
  // Links from the roster are a clean scoped view, not another persistent filter.
  const linkedDeck = deck && bundle?.filters.pools.includes(deck) ? deck : undefined
  const filter = { ...(linkedDeck ? { ...EMPTY_FILTER, pools: [linkedDeck] } : facets), query: linkedDeck ? '' : query }
  const setFilter = (next: CardFilter) => {
    setFacets({ ...next, query: '' })
    setQuery(next.query)
    if (deck) void navigate({ search: {}, replace: true })
  }
  const cards = useFilteredCards(bundle, filter)
  const colors = usePoolColors(bundle)
  const version = getGameVersion()

  return (
    <ContentPage active="/cards" title={t('card.title')}
      browsing={{ scope: 'cards', ready: !!bundle, resultsKey: JSON.stringify(filter) }}>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold md:text-3xl">{t('card.title')}</h1>
        {version && <span className="text-xs text-muted-foreground">{t('encyclopedia.gameVersion', { version })}</span>}
      </div>
      <div className="mb-4 flex flex-col gap-3">
        <CatalogSearchInput
          value={filter.query}
          onChange={event => setFilter({ ...filter, query: event.target.value })}
          placeholder={t('card.searchPlaceholder')}
          submitLabel={t('card.searchPlaceholder')}
          clearLabel={t('card.clearSearch')}
          onClear={() => setFilter({ ...filter, query: '' })}
          className="w-full max-w-md"
          data-testid="card-search"
        />
        {bundle && <CardFilters bundle={bundle} filter={filter} onChange={setFilter} />}
      </div>
      {loadError ? (
        <p role="alert" className="py-8 text-center text-sm text-destructive">{loadError}</p>
      ) : !bundle ? (
        <PageLoading />
      ) : !cards.length ? (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">{t('card.noResults')}</p>
      ) : (
        <div className={cardGridClass}>
          {cards.map(card => (
            <CardTile key={card.id} card={card} name={bundle.cardText[card.id]?.name ?? card.id} deck={linkedDeck}
              poolColor={card.pool ? colors[card.pool] : undefined} />
          ))}
        </div>
      )}
    </ContentPage>
  )
}
