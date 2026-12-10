// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { CatalogFacetMenu, CatalogFacetOption, CatalogFacetTrack, hasCatalogFacetPreviewParam, readCatalogFacetPreview, readInitialOpenFacet, setCatalogFacetPreview, useCatalogFacetMenus } from './catalog-facets'

afterEach(cleanup)

function Catalog() {
  const menu = useCatalogFacetMenus()
  const [selected, setSelected] = useState(false)
  return <>
    <input aria-label="Search records" defaultValue="ore" />
    <CatalogFacetTrack>
      <CatalogFacetMenu {...menu('elements')} label="Elements" count={Number(selected)} testId="elements">
        <CatalogFacetOption active={selected} label="Fire" onClick={() => setSelected(value => !value)} />
      </CatalogFacetMenu>
      <CatalogFacetMenu {...menu('types')} label="Types" count={0} testId="types">
        <CatalogFacetOption active={false} label="Ranged" onClick={() => {}} />
      </CatalogFacetMenu>
    </CatalogFacetTrack>
  </>
}

it('keeps selection and search when switching panels, and restores focus without reopening after Escape', async () => {
  render(<Catalog />)
  fireEvent.click(screen.getByRole('button', { name: 'Elements' }))
  const fire = await screen.findByRole('button', { name: 'Fire' })
  fireEvent.click(fire)
  expect(fire.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Types' }))
  await screen.findByRole('button', { name: 'Ranged' })
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Ranged' })).toBeNull())
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Types' }))
  fireEvent.click(screen.getByRole('button', { name: 'Elements' }))
  expect((await screen.findByRole('button', { name: 'Fire' })).getAttribute('aria-pressed')).toBe('true')
  expect((screen.getByRole('textbox', { name: 'Search records' }) as HTMLInputElement).value).toBe('ore')
})

it('parses opt-in preview and initial open facet query parameters without changing defaults', async () => {
  expect(readCatalogFacetPreview('')).toBeNull()
  expect(readCatalogFacetPreview('?facetPreview=invalid')).toBeNull()
  expect(readCatalogFacetPreview('?facetPreview=default')).toBeNull()
  expect(readCatalogFacetPreview('?facetPreview=a')).toBe('A')
  expect(readCatalogFacetPreview('?facetPreview=B')).toBe('B')
  expect(readCatalogFacetPreview('?facetPreview=C')).toBe('C')
  expect(readCatalogFacetPreview('?facetPreview=abc')).toBe('ABC')
  expect(readCatalogFacetPreview('?facetPreview=ABC')).toBe('ABC')
  expect(hasCatalogFacetPreviewParam('')).toBe(false)
  expect(hasCatalogFacetPreviewParam('?facetPreview=default')).toBe(true)
  expect(hasCatalogFacetPreviewParam('?facetPreview=C')).toBe(true)
  expect(hasCatalogFacetPreviewParam('?facetPreview=ABC')).toBe(true)
  expect(readInitialOpenFacet('')).toBeNull()
  expect(readInitialOpenFacet('?openFacet=elements')).toBe('elements')

  window.history.replaceState({}, '', '/?facetPreview=B&openFacet=elements')
  try {
    render(<Catalog />)
    const fire = await screen.findByRole('button', { name: 'Fire' })
    const panel = fire.closest('[data-catalog-facet-panel]')
    expect(panel?.getAttribute('data-facet-preview')).toBe('B')
    fireEvent.click(fire)
    expect(fire.getAttribute('aria-pressed')).toBe('true')
    setCatalogFacetPreview('ABC', 'elements')
    await waitFor(() => expect(panel?.getAttribute('data-facet-preview')).toBe('ABC'))
    expect(window.location.search).toBe('?facetPreview=ABC&openFacet=elements')
    expect(panel?.querySelector('.arkive-facet-preview-caret-hybrid')).not.toBeNull()
    expect(panel?.querySelector('[data-catalog-facet-scroll]')).not.toBeNull()
    expect(fire.getAttribute('aria-pressed')).toBe('true')
    setCatalogFacetPreview('C', 'elements')
    await waitFor(() => expect(panel?.getAttribute('data-facet-preview')).toBe('C'))
    expect(window.location.search).toBe('?facetPreview=C&openFacet=elements')
    expect(panel?.querySelector('.arkive-facet-preview-caret')).not.toBeNull()
    expect(panel?.querySelector('.arkive-facet-preview-caret-hybrid')).toBeNull()
    expect(fire.getAttribute('aria-pressed')).toBe('true')
    setCatalogFacetPreview(null, 'elements')
    await waitFor(() => expect(panel?.getAttribute('data-facet-preview')).toBeNull())
    expect(panel?.querySelector('.arkive-facet-preview-caret-hybrid')).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull())
  } finally {
    window.history.replaceState({}, '', '/')
  }
})
