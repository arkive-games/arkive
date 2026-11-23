import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ContentPage } from '../../components/ContentPage'
import type { Character } from '../../lib/data'
import { useBundle } from '../../lib/useBundle'
import { iconUrl } from '../../lib/urls'
import { NotFound, PageLoading } from '../cards/components'

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </div>
  )
}

function CharacterCard({ character, name, description }: { character: Character; name: string; description?: string }) {
  const { t } = useTranslation()
  return (
    <Link
      to="/characters/$id"
      params={{ id: character.id }}
      data-testid="character-card"
      className="flex min-w-0 items-start gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-ring"
      style={character.color ? { borderLeftColor: character.color, borderLeftWidth: 4 } : undefined}
    >
      {character.icon ? (
        <img src={iconUrl(character.icon)} alt="" loading="lazy" className="size-14 shrink-0 object-contain sm:size-20" />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 className="text-lg font-bold">
          {name}
        </h2>
        {description ? <p className="line-clamp-2 text-sm text-muted-foreground">{description}</p> : null}
        <div className="mt-auto grid grid-cols-2 gap-x-4 gap-y-1">
          <Stat label={t('character.startingHp')} value={character.startingHp} />
          <Stat label={t('character.maxEnergy')} value={character.maxEnergy} />
          {character.orbSlots > 0 ? <Stat label={t('character.orbSlots')} value={character.orbSlots} /> : null}
          {character.cardCount ? <Stat label={t('character.cardCount')} value={character.cardCount} /> : null}
        </div>
      </div>
    </Link>
  )
}

export default function CharacterListPage() {
  const { t } = useTranslation()
  const { bundle, loadError } = useBundle()

  // Only playable characters are listed: the rest are internal placeholders
  // (a "random" picker and a debug character with 1000 HP).
  const playable = bundle?.characters.filter((c) => c.playable) ?? []

  return (
    <ContentPage active="/characters" title={t('character.title')}
      browsing={{ scope: 'characters', ready: !!bundle && !loadError }}>
      <h1 className="mb-5 text-2xl font-bold md:text-3xl">{t('character.title')}</h1>
      {loadError ? (
        <p role="alert" className="py-8 text-center text-sm text-destructive">{loadError}</p>
      ) : !bundle ? (
        <PageLoading />
      ) : playable.length === 0 ? (
        <NotFound />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {playable.map(c => <CharacterCard key={c.id} character={c}
            name={bundle.characterText[c.id]?.name ?? c.id}
            description={bundle.characterText[c.id]?.description} />)}
        </div>
      )}
    </ContentPage>
  )
}
