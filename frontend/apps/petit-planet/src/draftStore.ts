import type { DraftSection, Section } from './data'

export interface Draft {
  section: DraftSection
  category: string
  target: string
  name: string
  obtain: string
  image: Blob
}
async function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('petit-planet-private-drafts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'section' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
export async function accessDraft(section: DraftSection, action: 'load' | 'delete' | Draft) {
  const db = await openStore()
  return new Promise<Draft | undefined>((resolve, reject) => {
    const tx = db.transaction('drafts', action === 'load' ? 'readonly' : 'readwrite')
    const store = tx.objectStore('drafts')
    const request = action === 'load' ? store.get(section) : action === 'delete' ? store.delete(section) : store.put(action)
    tx.oncomplete = () => { db.close(); resolve(action === 'load' ? request.result : undefined) }
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error) }
  })
}
export async function loadSectionDraft(section: Section) {
  const current = await accessDraft(section, 'load')
  if (current || section !== 'plants') return current
  return accessDraft('ingredients', 'load')
}
export async function deleteSectionDraft(section: Section, legacySource?: DraftSection) {
  await accessDraft(section, 'delete')
  if (legacySource && legacySource !== section) await accessDraft(legacySource, 'delete')
}
