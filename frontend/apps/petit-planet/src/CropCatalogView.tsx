import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Heart, Sprout } from 'lucide-react'
import { nameOf, plantEntryOf, recipes, type Language } from './data'
import {
  cropFamilies,
  cropFamilyByKey,
  specimenDescription,
  specimenName,
  type PlantSpecimen,
} from './specimens'
import { cropLabels, cropProfile } from './cropForms'
import type { useCatalogCollection } from './collections'
import { FishOwnedButton } from './FishCollectionView'
import { EntryCorrection } from './EntryCorrection'

const textLink = 'font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
const subheading = 'mb-3 text-base font-semibold'

function CropThumb({ src, alt = '', className = 'size-full object-contain' }: { src: string; alt?: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <Sprout className="size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
  return (
    <img
      src={import.meta.env.BASE_URL + src.slice(1)}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

export function CropFamilyList({
  matchingIds,
  language,
  collection,
}: {
  matchingIds: ReadonlySet<string>
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const { t } = useTranslation()

  const visibleGroups = cropFamilies
    .map(group => ({
      group,
      visibleMembers: group.members.filter(member => matchingIds.has(member.route)),
      ownedInGroup: group.members.filter(member => collection.isOwned(member.route)).length,
    }))
    .filter(item => item.visibleMembers.length > 0)

  if (!visibleGroups.length) return null

  return (
    <div className="crop-family-list" data-testid="crop-family-list">
      {visibleGroups.map(({ group, visibleMembers, ownedInGroup }) => {
        const familyLabel = nameOf(language, group.key as Parameters<typeof nameOf>[1])
        const originLabel = t('cropCatalog.origins.' + group.origin)
        const complete = ownedInGroup === group.members.length
        return (
          <section
            key={group.key}
            className="crop-family-group"
            data-crop-family={group.key}
            aria-label={familyLabel}
          >
            <header className="crop-family-header">
              <div className="crop-family-heading">
                <h2 className="crop-family-title">{familyLabel}</h2>
                <span className="crop-family-meta">
                  <span>{originLabel}</span>
                  <span className="handbook-dot" aria-hidden>·</span>
                  <span className="tabular-nums">{t('specimenDays', { count: group.days })}</span>
                  <span className="handbook-dot" aria-hidden>·</span>
                  <span className="tabular-nums">{t('cropCatalog.harvestCount', { count: group.harvests })}</span>
                </span>
              </div>
              <span className="crop-family-rule" aria-hidden />
              <span
                className="crop-family-progress tabular-nums"
                data-complete={complete ? 'true' : undefined}
                data-testid={`crop-family-progress-${group.key}`}
              >
                {t('cropCatalog.groupProgress', { owned: ownedInGroup, total: group.members.length })}
              </span>
            </header>
            <ul className="crop-slot-grid">
              {visibleMembers.map(member => {
                const title = specimenName(member.id, language)
                const owned = collection.isOwned(member.route)
                return (
                  <li
                    key={member.route}
                    className="crop-slot"
                    data-record={member.route}
                    data-catalog="plants"
                    data-quality={member.grade}
                    data-owned={owned ? 'true' : undefined}
                  >
                    <div className="crop-slot-top">
                      {member.number && <span className="crop-slot-num tabular-nums">{member.number}</span>}
                      {member.grade && (
                        <span className="crop-slot-grade" data-quality={member.grade}>
                          {t('dishQualities.' + member.grade)}
                        </span>
                      )}
                    </div>
                    <a href={'#plants/' + member.route} className="crop-slot-link">
                      <span className="crop-slot-stage handbook-image" data-quality={member.grade}>
                        <span className="handbook-art-stage">
                          <CropThumb src={member.image ?? ''} />
                        </span>
                      </span>
                      <span className="crop-slot-name">{title}</span>
                    </a>
                    <div className="crop-slot-actions">
                      <FishOwnedButton
                        fishName={title}
                        owned={owned}
                        onToggle={() => collection.toggleOwned(member.route)}
                        testId={`fish-owned-toggle-${member.route}`}
                      />
                      <EntryCorrection section="plants" id={member.route} name={title} variant="slot" />
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

export function CropDetailContent({
  specimen,
  language,
}: {
  specimen: PlantSpecimen
  language: Language
}) {
  const { t } = useTranslation()
  const title = specimenName(specimen.id, language)
  const description = specimenDescription(specimen, language)
  const family = specimen.family ? cropFamilyByKey.get(specimen.family) : undefined
  const basePlant = specimen.family ? plantEntryOf(specimen.family) : plantEntryOf(specimen.route)
  const profile = specimen.family ? cropProfile(specimen.family) : cropProfile(specimen.route)
  const dish = profile && recipes.find(r => r.id === profile.recipe)
  const usedRecipes = basePlant ? recipes.filter(r => basePlant.recipes.includes(r.id)) : []

  const facts: [string, React.ReactNode][] = [
    [t('category'), t('kinds.crop')],
    ...(specimen.grade ? [[t('creatureQuality'), t('quality.' + specimen.grade)] as [string, React.ReactNode]] : []),
    ...(specimen.origin ? [[t('cropCatalog.origin'), t('cropCatalog.origins.' + specimen.origin)] as [string, React.ReactNode]] : []),
    ...(specimen.days !== undefined ? [[t('specimenMaturity'), <span key="days" className="tabular-nums">{t('specimenDays', { count: specimen.days })}</span>] as [string, React.ReactNode]] : []),
    ...(specimen.harvests !== undefined ? [[t('cropCatalog.harvests'), <span key="harvests" className="tabular-nums">{t('cropCatalog.harvestCount', { count: specimen.harvests })}</span>] as [string, React.ReactNode]] : []),
    ...(basePlant?.obtain ? [[t('obtain'), t(basePlant.obtain)] as [string, React.ReactNode]] : []),
  ]

  return (
    <>
      <div className="crop-detail-hero">
        <span
          aria-hidden
          data-quality={specimen.grade}
          className="handbook-image crop-detail-portrait relative grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 p-2.5 text-muted-foreground"
        >
          <span className="handbook-detail-stage">
            <CropThumb src={specimen.image ?? ''} />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="crop-detail-badges">
            {specimen.number && (
              <span className="crop-detail-number tabular-nums" data-testid="crop-detail-number">
                {specimen.number}
              </span>
            )}
            {specimen.grade && (
              <span className="crop-detail-grade-pill" data-quality={specimen.grade}>
                {t('quality.' + specimen.grade)}
              </span>
            )}
            {specimen.score !== undefined && (
              <span className="crop-detail-score tabular-nums" data-testid="crop-detail-score">
                <Heart aria-hidden className="size-3.5 shrink-0" />
                {t('cropCatalog.score')} +{specimen.score}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold">{title}</h1>
          {description && (
            <p className="crop-detail-desc mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground" data-testid="crop-detail-desc">
              {description}
            </p>
          )}
        </div>
      </div>

      <dl className="handbook-detail-table mt-6 max-w-2xl divide-y divide-border border-y border-border text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="handbook-detail-row">
            <dt className="font-semibold">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>

      {specimen.stages && specimen.stages.length > 0 && (
        <section className="mt-6 max-w-2xl" data-testid="crop-growth-stages">
          <h2 className={subheading}>{t('cropCatalog.growthStages')}</h2>
          <ol className="crop-stages-track">
            {specimen.stages.map((stage, index) => (
              <li key={stage.kind} className="crop-stage-item">
                <div className="crop-stage-card">
                  <span className="crop-stage-art">
                    <CropThumb src={stage.image} />
                  </span>
                  <span className="crop-stage-label">{t('cropCatalog.stageLabels.' + stage.kind)}</span>
                </div>
                {index < specimen.stages!.length - 1 && (
                  <ChevronRight aria-hidden className="crop-stage-arrow size-4 shrink-0 text-muted-foreground" />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {family && (
        <section className="mt-6 max-w-3xl" data-testid="crop-family-variants">
          <h2 className={subheading}>{t('cropCatalog.familyMembers')}</h2>
          <ul className="crop-variant-strip">
            {family.members.map(member => {
              const current = member.route === specimen.route
              const label = specimenName(member.id, language)
              return (
                <li key={member.route}>
                  <a
                    href={'#plants/' + member.route}
                    aria-current={current ? 'page' : undefined}
                    className="crop-variant-pill"
                    data-quality={member.grade}
                  >
                    <span className="crop-variant-thumb handbook-image" data-quality={member.grade}>
                      <span className="handbook-art-stage">
                        <CropThumb src={member.image ?? ''} />
                      </span>
                    </span>
                    <span className="crop-variant-info">
                      {member.number && <span className="crop-variant-num tabular-nums">{member.number}</span>}
                      <span className="crop-variant-name">{label}</span>
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {profile && dish && specimen.family && (
        <section className="mt-6 max-w-2xl">
          <h2 className={subheading}>{t('cropForms.heading')}</h2>
          <ul className="space-y-3">
            {profile.forms.map((form, i) => (
              <li key={form.item} className="text-sm">
                <strong>{cropLabels(specimen.family!, language)[i]}</strong>
                <p>{t('cropForms.' + form.kind + 'Tip')}</p>
                {form.observation ? (
                  <a className={textLink} href={'https://www.miyoushe.com/planet/article/' + form.observation} target="_blank" rel="noreferrer">
                    {t('cropForms.record')}
                  </a>
                ) : (
                  <p className="text-muted-foreground">{t('cropForms.listed')}</p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            {t('cropForms.use')} · <a className={textLink} href={'#recipes/' + dish.id}>{nameOf(language, dish.key)}</a>
          </p>
        </section>
      )}

      {usedRecipes.length > 0 && (
        <section className="mt-6 max-w-2xl">
          <h2 className={subheading}>{t('usedIn')}</h2>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {usedRecipes.map(r => (
              <li key={r.id}>
                <a href={'#recipes/' + r.id} className={textLink}>{nameOf(language, r.key)}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
