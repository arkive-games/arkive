const ALIASES: Record<string, string> = { material: 'Item', item: 'Item', itemId: 'Item', itemCraftId: 'ItemCraft', lootpackId: 'LootPack', lootPackId: 'LootPack', npc: 'Npc', npcId: 'Npc', skillId: 'Skill', zoneKey: 'Zone', iconId: 'Icon', template: 'NpcTemplate', CategoryGroupId: 'ItemMarketCategory', optionId: 'ItemOption', jewelOptionId: 'JewelOption' }
export function referenceTarget(field: string, tables: string[]): string | undefined {
 const base = field.replace(/^FK_/, '').replace(/\d+$/, '')
 const alias = ALIASES[base] ?? (/^materialId/.test(base) ? 'Item' : undefined)
 if (alias && tables.includes(alias)) return alias
 if (!field.startsWith('FK_') && !/Id(s)?$/.test(base)) return
 const normalized = base.replace(/Ids?$/, '').replaceAll('_', '').toLowerCase()
 return tables.find(t => t.toLowerCase() === normalized)
}
export function referenceIds(value: unknown): string[] {
 if (typeof value === 'number') return value > 0 ? [String(value)] : []
 if (typeof value !== 'string') return []
 return value.split(/[,;]/).map(s => s.trim()).filter(s => /^[A-Za-z0-9_-]+$/.test(s) && s !== '0' && s !== 'None')
}
