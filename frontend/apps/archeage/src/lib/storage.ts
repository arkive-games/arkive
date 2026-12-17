import { createArkiveThemeStorage } from '@gamemap/ui'
import { browserMemory, defineMemoryRecord, isStringArray, memoryPolicy } from '@gamemap/state-memory'
const filters = defineMemoryRecord({ id: 'visible-subtypes', namespace: 'archeage', surface: 'map', ...memoryPolicy.userPreference('clear-map-filters'), schemaVersion: '1.0.0', defaultValue: () => null as string[] | null, validate: (v: unknown): v is string[] | null => v === null || isStringArray(v) })
const completion = defineMemoryRecord({ id: 'completed', namespace: 'archeage', surface: 'map', ...memoryPolicy.durableProgress('clear-map-progress'), schemaVersion: '1.0.0', defaultValue: () => [] as string[], validate: isStringArray })
export interface View { x: number; y: number; zoom: number }
const view = defineMemoryRecord({ id: 'view', namespace: 'archeage', surface: 'map', ...memoryPolicy.recentActivity('clear-recent-map-view'), schemaVersion: '1.0.0', defaultValue: () => null as View | null, validate: (v: unknown): v is View | null => v === null || (typeof v === 'object' && ['x', 'y', 'zoom'].every(k => Number.isFinite((v as Record<string, unknown>)[k]))) })
export const themeStorage = createArkiveThemeStorage()
export const readFilters = () => browserMemory.read(filters)
export const writeFilters = (ids: string[]) => browserMemory.write(filters, ids)
export const readCompleted = () => browserMemory.read(completion)
export const writeCompleted = (ids: string[]) => browserMemory.write(completion, ids)
export const readView = () => browserMemory.read(view)
export const writeView = (value: View) => browserMemory.write(view, value)
