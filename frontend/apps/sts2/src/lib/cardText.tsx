import { Fragment, type ReactNode } from 'react'
import type { CardVar } from './data'
import { iconUrl } from './urls'

const TAG = /\[(\/?)([a-zA-Z][a-zA-Z0-9_]*)\]/g
const COLORS = new Set(['gold', 'green', 'red', 'blue', 'aqua', 'orange', 'pink', 'purple'])
const ENERGY_POOLS = new Set(['ironclad', 'silent', 'defect', 'necrobinder', 'regent'])

interface CardArguments {
  target?: string
  gainsBlock?: boolean
  energyPool?: string
  energyLabel?: string
  starLabel?: string
}

function splitOptions(text: string) {
  const options: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') depth++
    if (text[i] === '}') depth--
    if (text[i] === '|' && depth === 0) {
      options.push(text.slice(start, i))
      start = i + 1
    }
  }
  return [...options, text.slice(start)]
}

export function resolvePlaceholders(
  text: string,
  vars: Record<string, CardVar> | undefined,
  upgraded = false,
  { target, gainsBlock, energyPool }: CardArguments = {},
  styled = false,
): string {
  const conditions: Record<string, boolean> = {
    InCombat: false, OnTable: false, IsTargeting: false, IsOstyAlive: false, HasRider: false, IsRevealed: false,
    GainsBlock: !!gainsBlock,
  }
  const valueOf = (name: string) => name === 'IfUpgraded' ? Number(upgraded)
    : upgraded ? vars?.[name]?.upgraded ?? vars?.[name]?.base : vars?.[name]?.base
  const green = (value: string) => styled && value ? `[green]${value}[/green]` : value
  const energyTag = `energy_${energyPool && ENERGY_POOLS.has(energyPool) ? energyPool : 'colorless'}`
  function render(template: string, currentValue?: number): string {
    let output = ''
    for (let i = 0; i < template.length;) {
      if (template[i] !== '{') { output += template[i++]; continue }
      let depth = 1
      let end = i + 1
      while (end < template.length && depth > 0) {
        if (template[end] === '{') depth++
        if (template[end] === '}') depth--
        end++
      }
      if (depth) return output + template.slice(i)
      const original = template.slice(i, end)
      const expression = original.slice(1, -1)
      const [name, op = ''] = expression.split(/:(.*)/s, 2)
      const value = valueOf(name)
      const highlighted = upgraded && vars?.[name]?.upgraded !== undefined
      const coloredNumber = (number: number) => highlighted ? green(String(number)) : String(number)
      const options = (prefix = '') => splitOptions(op.slice(prefix.length))
      const plural = /^(?:diff\(\):)?plural(?:\(([^)]+)\))?:/.exec(op)
      let result: string | undefined
      if (!name && currentValue !== undefined) result = String(currentValue)
      else if (op.startsWith('show:')) {
        const [after = '', before = ''] = options('show:')
        result = upgraded ? green(render(after, value)) : render(before, value)
      } else if (plural && value !== undefined) {
        const branches = options(plural[0])
        const category = plural[1] === 'ru' || plural[1] === 'pl' ? new Intl.PluralRules(plural[1]).select(value) : null
        const branch = category ? (category === 'one' ? 0 : category === 'few' ? 1 : 2) : (value === 1 ? 0 : 1)
        result = render(branches[branch] ?? '', value)
      } else if (/^choose\(([^)]+)\):/.test(op)) {
        const split = op.indexOf('):')
        const choices = op.slice(7, split).split('|')
        const index = choices.indexOf(String(name === 'TargetType' ? target : value))
        const branches = splitOptions(op.slice(split + 2))
        result = render(branches[index < 0 ? choices.length : index] ?? '', value)
      } else if (Object.hasOwn(conditions, name)) {
        const [yes = '', no = ''] = options(op.startsWith('cond:') ? 'cond:' : '')
        result = render(conditions[name] ? yes : no)
      } else if (op.startsWith('cond:') && value !== undefined) {
        const [test, operator, threshold] = /^(>=|<=|!=|==|>|<|=)(-?\d+(?:\.\d+)?)\?/.exec(op.slice(5)) ?? []
        const operand = Number(threshold)
        if (test) {
          const passes = operator === '>' ? value > operand : operator === '<' ? value < operand
            : operator === '>=' ? value >= operand : operator === '<=' ? value <= operand
              : operator === '!=' ? value !== operand : value === operand
          const [whenTrue = '', whenFalse = ''] = splitOptions(op.slice(5 + test.length))
          result = render(passes ? whenTrue : whenFalse, value)
        }
      } else if (name === 'singleStarIcon') {
        result = styled ? '[star/]' : '1'
      } else if (/^(energyIcons|starIcons)\(\d*\)$/.test(op)) {
        const stars = op.startsWith('starIcons')
        const argument = /\((\d+)\)/.exec(op)?.[1]
        const count = argument === undefined ? value : Number(argument)
        if (count !== undefined) {
          const icon = stars ? '[star/]' : `[${energyTag}/]`
          result = styled ? !stars && (count <= 0 || count >= 4)
            ? coloredNumber(count) + icon : icon.repeat(Math.max(0, count)) : String(count)
        }
      } else if (value !== undefined) {
        switch (op) {
          case 'diff()': case 'diff)': case 'inverseDiff()': result = coloredNumber(value); break
          case 'percentMore()': result = String(Math.round((value - 1) * 100)); break
          case 'percentLess()': result = String(Math.round((1 - value) * 100)); break
          case 'abs()': result = String(Math.abs(value)); break
          case '': case 'num()': result = String(value); break
        }
      }
      output += result ?? original
      i = end
    }
    return output
  }
  return render(text)
}

function renderMarkup(text: string, keyPrefix: string, args?: CardArguments): ReactNode[] {
  const out: ReactNode[] = []
  const colors: string[] = []
  let last = 0
  let key = 0
  const append = (chunk: string) => {
    const color = colors.includes('green') ? 'green' : colors.at(-1)
    chunk.split('\n').forEach((line, i) => {
      if (i > 0) out.push(<br key={`${keyPrefix}-${key++}`} />)
      if (!line) return
      const id = `${keyPrefix}-${key++}`
      out.push(color ? <span key={id} data-spire-color={color}>{line}</span> : <Fragment key={id}>{line}</Fragment>)
    })
  }

  for (const match of text.matchAll(/\[(\/?)([a-zA-Z][a-zA-Z0-9_]*)(\/?)\]/g)) {
    append(text.slice(last, match.index))
    const tag = match[2].toLowerCase()
    if (match[3] && (tag === 'star' || tag.startsWith('energy_'))) {
      const stem = tag === 'star' ? 'star_icon' : `${tag.slice(7)}_energy_icon`
      out.push(<img key={`${keyPrefix}-${key++}`} className="spire-card-symbol" src={iconUrl(stem)}
        alt={tag === 'star' ? args?.starLabel ?? 'Star' : args?.energyLabel ?? 'Energy'} loading="lazy" />)
    } else if (COLORS.has(tag)) {
      if (!match[1]) colors.push(tag)
      else {
        const index = colors.lastIndexOf(tag)
        if (index >= 0) colors.splice(index, 1)
      }
    }
    last = match.index + match[0].length
  }
  append(text.slice(last))
  return out
}

export function CardText({ text, vars, upgraded = false, keyPrefix = 'ct', args }: {
  text: string
  vars?: Record<string, CardVar>
  upgraded?: boolean
  keyPrefix?: string
  args?: CardArguments
}) {
  return <>{renderMarkup(resolvePlaceholders(text, vars, upgraded, args, true), keyPrefix, args)}</>
}

/** Plain-text form, for search indexes and accessible summaries. */
export function cardTextToPlain(text: string, vars?: Record<string, CardVar>, upgraded = false, args?: CardArguments): string {
  return resolvePlaceholders(text, vars, upgraded, args).replace(TAG, '').replace(/\n/g, ' ')
}

export function hasUpgrade(vars: Record<string, CardVar> | undefined): boolean {
  return Object.values(vars ?? {}).some(v => v.upgraded !== undefined && v.upgraded !== v.base)
}
