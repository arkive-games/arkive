import { GuideLanguageNote } from './GuideLanguageNote'
import { useEffect, useMemo, useRef, type CSSProperties, type FormEvent, type MouseEvent } from 'react'
import { scrollToResults } from './scrollToResults'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@gamemap/auth'
import { defineMemoryRecord, isFiniteNumber, isString, memoryPolicy, useMemoryState } from '@gamemap/state-memory'
import type { SearchFieldInput } from '@gamemap/ui'
import {
  IconArrowLeft,
  IconArrowRight,
  IconX,
  IconBookmark,
  IconSearch,
} from '@tabler/icons-react'
import {
  GAME_CATEGORIES,
  countCatalogCategories,
  filterCatalogEntries,
  getGameCategories,
  paginateCatalogEntries,
  prioritizeFavorites,
  type GameCategory,
} from './gameCatalog'
import { GAME_LOGOS, siteHref, type SiteCard } from './sites'
import { useUserSystem } from './UserSystemState'
import { useCatalogFavorite } from './useCatalogFavorite'
import './all-games.css'

const PAGE_SIZE = 20
const queryRecord = defineMemoryRecord({
  id: 'query', namespace: 'site', surface: 'games-catalog',
  ...memoryPolicy.sessionContext('clear-game-search'),
  schemaVersion: '1.0.0', defaultValue: () => '', validate: isString,
})
const categoryRecord = defineMemoryRecord({
  id: 'category', namespace: 'site', surface: 'games-catalog',
  ...memoryPolicy.sessionContext('clear-game-filters'),
  schemaVersion: '1.0.0', defaultValue: () => 'all' as GameCategory,
  validate: (value: unknown): value is GameCategory => GAME_CATEGORIES.includes(value as GameCategory),
})
const pageRecord = defineMemoryRecord({
  id: 'page', namespace: 'site', surface: 'games-catalog',
  ...memoryPolicy.sessionContext('clear-game-page'),
  schemaVersion: '1.0.0', defaultValue: () => 1,
  validate: (value: unknown): value is number => isFiniteNumber(value) && value >= 1,
})

interface AllGamesPageProps {
  sites: readonly SiteCard[]
  onAuthRequired: () => void
  onOpenSite: (site: SiteCard) => void
}

interface CatalogGame {
  site: SiteCard
  id: string
  categories: ReturnType<typeof getGameCategories>
  searchText: string
  searchFields: readonly SearchFieldInput[]
}

export function AllGamesPage({ sites, onAuthRequired, onOpenSite }: AllGamesPageProps) {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { state, toggleFavoriteGame } = useUserSystem()
  const favoriteAction = useCatalogFavorite(toggleFavoriteGame, onAuthRequired)
  const [query, setQuery] = useMemoryState(queryRecord, { debounceMs: 200 })
  const [category, setCategory] = useMemoryState(categoryRecord)
  const [page, setPage] = useMemoryState(pageRecord)

  const entries = useMemo<CatalogGame[]>(
    () => sites.map((site) => {
      const name = t(site.nameKey)
      const desc = t(site.descKey)
      const alias = t(`catalog.alias.${site.id}`, { defaultValue: '' })
      return {
        site,
        id: site.id,
        categories: getGameCategories(site.id),
        searchText: `${name} ${desc} ${site.id} ${alias}`,
        searchFields: [
          { text: name, weight: 1 },
          { text: site.id, weight: 0.9 },
          { text: alias, weight: 0.85 },
          { text: desc, weight: 0.45 },
        ],
      }
    }),
    [sites, t],
  )
  const allCounts = useMemo(() => countCatalogCategories(entries), [entries])
  const categoryCounts = useMemo(() => countCatalogCategories(filterCatalogEntries(entries, 'all', query)), [entries, query])
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]')) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
  const filteredEntries = useMemo(
    () => prioritizeFavorites(filterCatalogEntries(entries, category, query), status === 'authenticated' ? state.favoriteGameIds : []),
    [category, entries, query, status, state.favoriteGameIds],
  )
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE))
  // Clamp the RESTORED page against the current filter. A persisted page survives a
  // filter change, and the pager is hidden when totalPages is 1 -- so a stale page 3
  // rendered the empty state with no control to get back.
  const safePage = Math.min(page, totalPages)
  const resultsRef = useRef<HTMLElement>(null)
  const goToPage = (next: number) => {
    setPage(next)
    scrollToResults(resultsRef.current)
  }
  const visibleEntries = paginateCatalogEntries(filteredEntries, safePage, PAGE_SIZE)

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPage(1)
  }

  return (
    <main className="catalog-main">
      <section className="home-shell catalog-hero" aria-labelledby="catalog-heading">
        <h1 id="catalog-heading" className="sr-only">{t('nav.allGames')}</h1>

        <div className="catalog-controls">
          <form className="catalog-search" role="search" onSubmit={submitSearch}>
            <IconSearch className="size-5 shrink-0" stroke={1.8} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return
                if (query) { setQuery(''); setPage(1) } else inputRef.current?.blur()
              }}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
              aria-label={t('catalog.searchLabel')}
              placeholder={t('catalog.searchPlaceholder')}
            />
            {query && <button type="button" className="catalog-search-clear" aria-label={t('catalog.clearSearch')} onClick={() => { setQuery(''); setPage(1); inputRef.current?.focus() }}><IconX className="size-4" /></button>}
            <button type="submit" aria-label={t('catalog.searchAction')}><IconArrowRight className="size-4" stroke={2.2} aria-hidden="true" /></button>
          </form>

          <div className="catalog-categories" aria-label={t('catalog.categoryLabel')}>
            <div>
              {GAME_CATEGORIES.filter((option) => allCounts[option] > 0).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={category === option ? 'is-active' : undefined}
                  aria-pressed={category === option}
                  onClick={() => {
                    setCategory(option)
                    setPage(1)
                  }}
                >
                  <span>{t(`catalog.genre.${option}`)}</span>
                  <small>{categoryCounts[option]}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="home-shell catalog-results" aria-labelledby="catalog-results-heading" ref={resultsRef}>
        <h2 id="catalog-results-heading" className="sr-only">{t('catalog.resultsTitle')}</h2>
        <span className="sr-only" role="status">{t('catalog.resultCount', { count: filteredEntries.length })}</span>

        {visibleEntries.length > 0 ? (
          <div className="catalog-grid">
            {visibleEntries.map((entry) => (
              <CatalogGameCard
                key={entry.site.id}
                game={entry}
                favorite={favoriteAction.authenticated && state.favoriteGameIds.includes(entry.site.id)}
                pending={favoriteAction.authLoading || favoriteAction.pending.includes(entry.id)}
                failed={favoriteAction.failed.includes(entry.id)}
                onFavorite={() => void favoriteAction.toggle(entry.id)}
                onOpen={() => onOpenSite(entry.site)}
              />
            ))}
          </div>
        ) : (
          <div className="catalog-empty" role="status">
            <IconSearch className="size-8" stroke={1.5} aria-hidden="true" />
            <strong>{t('catalog.emptyTitle')}</strong>
            <p>{t('catalog.emptyDescription')}</p>
          </div>
        )}

        {totalPages > 1 && (
          <nav className="catalog-pagination" aria-label={t('catalog.paginationLabel')}>
            <button
              type="button"
              disabled={safePage === 1}
              onClick={() => goToPage(Math.max(1, safePage - 1))}
              aria-label={t('catalog.previousPage')}
            >
              <IconArrowLeft className="size-4" stroke={1.8} />
            </button>
            <span>{t('catalog.pageStatus', { page: safePage, total: totalPages })}</span>
            <button
              type="button"
              disabled={safePage === totalPages}
              onClick={() => goToPage(Math.min(totalPages, safePage + 1))}
              aria-label={t('catalog.nextPage')}
            >
              <IconArrowRight className="size-4" stroke={1.8} />
            </button>
          </nav>
        )}
      </section>
    </main>
  )
}

function CatalogGameCard({
  game,
  favorite: isFavorite,
  onFavorite,
  pending,
  failed,
  onOpen,
}: {
  game: CatalogGame
  favorite: boolean
  onFavorite: () => void
  pending: boolean
  failed: boolean
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const name = t(game.site.nameKey)
  const handleFavorite = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    onFavorite()
  }

  const href = siteHref(game.site)
  const cover = game.site.catalogCover
  const body = (
    <>
      <span className="catalog-game-cover">
        <img
          src={cover?.src ?? game.site.banner ?? game.site.bg}
          alt=""
          style={{
            '--cover-position': cover?.position ?? game.site.bannerPosition ?? game.site.bgPosition,
            '--cover-square-position': cover?.squarePosition,
            '--cover-zoom': cover?.zoom,
            '--cover-square-zoom': cover?.squareZoom,
          } as CSSProperties}
        />
        <span className="catalog-game-glass" aria-hidden="true" />
      </span>
      <span className="catalog-game-copy">
        <span className="catalog-game-name"><img src={game.site.icon ?? GAME_LOGOS[game.site.id]} alt="" /><strong>{name}</strong></span>
        <GuideLanguageNote site={game.site} />
        {game.site.comingSoon && <span className="soon-badge">{t('comingSoon.badge')}</span>}
        <small>{t(`catalog.summary.${game.site.id}`, { defaultValue: t(game.site.descKey) })}</small>
      </span>
    </>
  )

  return (
    <article
      style={{
        '--catalog-hover-light': game.site.catalogHover.light,
        '--catalog-hover-dark': game.site.catalogHover.dark,
      } as CSSProperties}
      className={game.site.comingSoon ? 'catalog-game-card is-soon' : 'catalog-game-card'}
    >
      {href ? (
        <a href={href} className="catalog-game-link" onClick={onOpen}>{body}</a>
      ) : (
        <span className="catalog-game-link is-inert">{body}</span>
      )}
      <button
        type="button"
        className={isFavorite ? 'catalog-bookmark is-active' : 'catalog-bookmark'}
        onClick={handleFavorite}
        disabled={pending}
        aria-busy={pending || undefined}
        aria-pressed={isFavorite}
        aria-label={t('action.favorite', { game: name })}
      >
        <IconBookmark className="size-5" stroke={1.8} />
      </button>
      {failed && <p role="alert" className="catalog-favorite-error">{t('catalogStatus.failed')} <button type="button" disabled={pending} onClick={onFavorite}>{t('catalogStatus.retry')}</button></p>}
    </article>
  )
}
