import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Copy } from 'lucide-react'
import type { EngineMarker } from '@gamemap/map-engine-gl'
import { MarkerDetailDrawer, markerDetailLabelsFor } from '@gamemap/map-shell'
import { iconUrl, type WorldPoint } from '../lib/data'
import { RecordLink } from '../components/Record'
export function MarkerDetail({ marker, point, anchored, onClose, onComplete }: { marker: EngineMarker; point?: WorldPoint; anchored: boolean; onClose: () => void; onComplete: () => void }) {
 const { t, i18n } = useTranslation()
 const [copied, setCopied] = useState(false)
 const position = Math.round(marker.x) + ', ' + Math.round(marker.y)
 return <MarkerDetailDrawer name={marker.localizedName || marker.subtypeLabel} icon={point?.icon ? <img src={iconUrl(point.icon)} className="size-8 object-contain" alt="" /> : undefined}
 positionValue={position} positionCopyValue={position} description={marker.localizedDescription} anchored={anchored} onClose={onClose} showCommentsTab={false}
 labels={{ ...markerDetailLabelsFor(i18n.resolvedLanguage ?? 'en-US'), close: t('close'), position: t('position'), copyPosition: t('position'), copied: t('copied'), copyFailed: t('error'), details: t('description'), description: t('description'), scrollArea: t('description'), collapseSection: title => t('collapse') + ' ' + title, expandSection: title => t('expand') + ' ' + title }}
 completeAction={point?.table === 'Coordinate' ? undefined : { completed: Boolean(marker.completed), label: t('complete'), completedLabel: t('completed'), onToggle: onComplete }}>
 <div className="space-y-3 p-3">{point?.npcCandidates && point.npcCandidates.length > 1 && <section className="space-y-2 text-sm"><h3>{t('related')}</h3>{point.npcCandidates.map(n => <p key={n.id}><RecordLink table="Npc" id={n.id} /></p>)}</section>}<div className="flex flex-wrap gap-2">{point && point.table !== 'Coordinate' && <Link className="aa-button" to="/wiki/$table/$id" params={{ table: point.table, id: point.recordId }}>{t('wiki')}</Link>}<button className="aa-button" title={t('copy')} aria-label={t('copy')} onClick={() => { void navigator.clipboard.writeText(location.href).then(() => setCopied(true)).catch(() => setCopied(false)) }}><Copy className="size-4" />{copied && t('copied')}</button></div></div>
 </MarkerDetailDrawer>
}
