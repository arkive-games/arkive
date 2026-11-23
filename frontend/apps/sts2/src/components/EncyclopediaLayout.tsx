import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArkiveEncyclopediaWorkspace } from '@gamemap/map-shell'
import { defineMemoryRecord, isBoolean, memoryPolicy, useMemoryState } from '@gamemap/state-memory'
import { isReferenceRoute, REFERENCE_ENTRIES, type ReferenceRoute } from './encyclopediaNavigation'

const railRecord = defineMemoryRecord({
  id: 'rail-collapsed', namespace: 'sts2', surface: 'encyclopedia',
  ...memoryPolicy.sessionContext('reset-encyclopedia-navigation'),
  schemaVersion: '1.0.0', defaultValue: () => false, validate: isBoolean,
})

export function EncyclopediaLayout({ active, children }: { active: ReferenceRoute; children: ReactNode }) {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useMemoryState(railRecord)
  const entries = REFERENCE_ENTRIES.map(({ key, labelKey, icon: Icon }) => ({
    key, label: t(labelKey), icon: <Icon className="size-6" strokeWidth={1.8} aria-hidden />,
  }))
  return (
    <ArkiveEncyclopediaWorkspace
      groups={[{ key: 'reference', label: '', entries }]}
      active={active} label={t('encyclopedia.title')}
      collapsed={collapsed} onCollapsedChange={setCollapsed}
      collapseLabel={t('encyclopedia.collapse')} expandLabel={t('encyclopedia.expand')}
      renderLink={(entry, className, content) => isReferenceRoute(entry.key) && (
        <Link to={entry.key} search={{}} className={className} aria-label={entry.label}
          aria-current={entry.key === active ? 'page' : undefined}>{content}</Link>
      )}
    >
      {children}
    </ArkiveEncyclopediaWorkspace>
  )
}
