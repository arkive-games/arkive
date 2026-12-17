import { useMemo } from 'react'
import type { AccessoryMeta, AccessoryOffer } from '@/lib/data'
import type { AccessoryKind, AccessorySlot } from '@/calc/types'
import { ACCESSORY_KINDS } from '@/calc/types'
import { gradePalette } from '@/lib/gearLabels'
import { readQuality } from '@/lib/quality'
import { plainText } from '@/components/RichText'
import { SearchSelect } from '@/components/SearchSelect'

/** Card headings. Two earrings and two rings, so the kind alone is ambiguous. */
const SLOT_LABELS = ['项链', '耳环 1', '耳环 2', '戒指 1', '戒指 2']

const KIND_LABELS: Record<AccessoryKind, string> = {
  necklace: '项链',
  earring: '耳环',
  ring: '戒指',
}

/**
 * The five accessories, one card each.
 *
 * Each card carries the accessory itself — chosen from one list grouped by item
 * level, so a single pick fixes name, icon and stat ranges together — the main
 * stat and vitality as the game's tooltip shows them, the quality those two
 * invert to, and the three affix lines.
 *
 * Quality is read-only on purpose. It is not a stored field: the client derives
 * the stats FROM the quality, so the stats are the honest input and the quality
 * is what they mean. Showing both inversions when they disagree turns a mistyped
 * number into something visible rather than a silently wrong score.
 */
export function AccessoryCards({
  meta,
  names,
  lineValues,
  slots,
  onChange,
}: {
  meta: AccessoryMeta
  names: Record<string, string>
  /** `accessory_line_values` for the current role. */
  lineValues: Record<string, number>
  slots: AccessorySlot[]
  onChange: (index: number, next: AccessorySlot) => void
}) {
  const byId = useMemo(() => {
    const map = new Map<string, AccessoryOffer>()
    for (const item of meta.items) map.set(item.id, item)
    return map
  }, [meta.items])

  /** Offers per kind, newest item level first — the order the selector shows. */
  const byKind = useMemo(() => {
    const map = new Map<AccessoryKind, AccessoryOffer[]>()
    for (const item of meta.items) {
      const list = map.get(item.slot) ?? []
      list.push(item)
      map.set(item.slot, list)
    }
    return map
  }, [meta.items])

  /**
   * Affix options for the current role.
   *
   * The label is the game's own sentence (对敌人造成的伤害+2.00%) where the
   * client has one. It does not for the support role: those twelve ids live in an
   * id space with no row in any table, so they keep the bare percentage rather
   * than an invented name.
   */
  const lineOptions = useMemo(
    () =>
      Object.entries(lineValues).map(([id, amp]) => {
        const key = meta.lines[id]?.name_key
        const named = key ? plainText(names[key] ?? '') : ''
        return { id, label: named || `+${(amp * 100).toFixed(2)}%` }
      }),
    [lineValues, meta.lines, names],
  )

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {slots.map((slot, i) => (
        <AccessoryCard
          key={i}
          label={SLOT_LABELS[i] ?? KIND_LABELS[ACCESSORY_KINDS[i]]}
          kind={ACCESSORY_KINDS[i]}
          offers={byKind.get(ACCESSORY_KINDS[i]) ?? []}
          offer={slot.itemId ? byId.get(slot.itemId) : undefined}
          names={names}
          lineOptions={lineOptions}
          slot={slot}
          onChange={(next) => onChange(i, next)}
        />
      ))}
    </div>
  )
}

function AccessoryCard({
  label,
  kind,
  offers,
  offer,
  names,
  lineOptions,
  slot,
  onChange,
}: {
  label: string
  kind: AccessoryKind
  offers: AccessoryOffer[]
  offer: AccessoryOffer | undefined
  names: Record<string, string>
  lineOptions: { id: string; label: string }[]
  slot: AccessorySlot
  onChange: (next: AccessorySlot) => void
}) {
  const quality = readQuality(slot.mainStat, slot.con, offer)

  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card/60 p-3">
      <header className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {offer?.icon_slug ? (
            <img
              src={`/accessories/${offer.icon_slug}.png`}
              alt=""
              className="size-6 shrink-0 rounded"
              loading="lazy"
            />
          ) : (
            <span aria-hidden className="size-6 shrink-0 rounded bg-muted/40" />
          )}
          <span className="truncate text-sm font-medium">{label}</span>
        </span>
        <QualityBadge reading={quality} />
      </header>

      <SearchSelect
        ariaLabel={`${label} 首饰`}
        value={slot.itemId}
        onChange={(itemId) => onChange({ ...slot, itemId })}
        options={offers.map((item) => ({
          value: item.id,
          label: plainText(names[item.name_key] ?? item.id),
          search: `${item.itemLevel} ${item.id}`,
          icon: <GradeDot grade={item.grade} />,
          meta: (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {item.itemLevel}
            </span>
          ),
        }))}
        labels={{
          empty: `未选择${KIND_LABELS[kind]}`,
          search: '搜索装等或名称…',
          notFound: '没有匹配的首饰',
        }}
      />

      {/* Stacked, not side by side: five cards in a row leave a half-card about
          85px, which truncates the range placeholder ("11806–15" instead of
          11806–15155). Label beside the field keeps the extra height to two rows. */}
      <div className="space-y-1">
        <StatInput
          label="主属性"
          ariaLabel={`${label} 主属性`}
          value={slot.mainStat}
          hint={offer && range(offer.mainStat)}
          onChange={(mainStat) => onChange({ ...slot, mainStat })}
        />
        <StatInput
          label="体力"
          ariaLabel={`${label} 体力`}
          value={slot.con}
          hint={offer && range(offer.con)}
          onChange={(con) => onChange({ ...slot, con })}
        />
      </div>

      <div className="space-y-1">
        {slot.lines.map((line, n) => (
          <select
            key={n}
            aria-label={`${label} 词条 ${n + 1}`}
            value={line}
            onChange={(e) => {
              const lines = [...slot.lines]
              lines[n] = e.target.value
              onChange({ ...slot, lines })
            }}
            className="w-full truncate rounded-md border border-border bg-background px-2 py-1 text-sm"
          >
            <option value="">无</option>
            {lineOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        ))}
      </div>
    </section>
  )
}

function GradeDot({ grade }: { grade: number }) {
  const palette = gradePalette(grade)
  return (
    <span
      aria-hidden
      className="size-2 shrink-0 rounded-full"
      style={{ background: palette === null ? 'transparent' : `var(--grade-${palette}-ring)` }}
    />
  )
}

/** The stat's span from quality 0 to 100, so a typo is obvious before it scores. */
function range(stat: { value: number; deviation: number }): string {
  return `${stat.value - stat.deviation}–${stat.value + stat.deviation}`
}

function StatInput({
  label,
  ariaLabel,
  value,
  hint,
  onChange,
}: {
  label: string
  /**
   * Named explicitly rather than by the wrapping label, for two reasons: the
   * visible label is just 主属性 on all five cards, and the range hint sits inside
   * the label element, so it would otherwise be read out as part of the name
   * ("主属性 15178–20536") and change whenever an accessory is swapped.
   */
  ariaLabel: string
  value: number
  hint: string | undefined
  onChange: (value: number) => void
}) {
  return (
    <label className="flex min-w-0 items-center gap-2">
      {/* w-10 fits 主属性 at text-xs (36px) exactly; w-12 stole the width the
          range placeholder needs for its last digit. */}
      <span className="w-10 shrink-0 text-xs text-muted-foreground">{label}</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        aria-label={ariaLabel}
        value={value || ''}
        // The range is the placeholder rather than a line of its own: five cards
        // in a row leave each stat about 85px, which truncates "15178–20536" to
        // "15178–20…", and the hint is only wanted while the field is empty.
        placeholder={hint ?? '0'}
        title={hint}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm tabular-nums placeholder:text-xs placeholder:text-muted-foreground"
      />
    </label>
  )
}

/**
 * The derived quality, or both readings when they disagree.
 *
 * A disagreement is shown rather than resolved: main stat and vitality are driven
 * by the same roll, so two different answers mean one of the numbers is wrong,
 * and picking a winner would hide that.
 */
function QualityBadge({ reading }: { reading: ReturnType<typeof readQuality> }) {
  const { mainStat, con, agree } = reading
  if (mainStat === null && con === null) return null

  const fmt = (q: number | null) => (q === null ? '—' : q.toFixed(1))
  if (!agree) {
    return (
      <span
        title="主属性与体力算出的品质不一致，请核对数值"
        className="shrink-0 rounded-full border border-orange-500/50 px-2 py-0.5 text-xs tabular-nums text-orange-400"
      >
        {fmt(mainStat)} / {fmt(con)}
      </span>
    )
  }
  return (
    <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs tabular-nums">
      品质 {fmt(mainStat ?? con)}
    </span>
  )
}
