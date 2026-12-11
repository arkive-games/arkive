// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import {
  CatalogFacetChoice,
  CatalogFacetGrid,
  CatalogFacetGroup,
  CatalogFacetMenu,
  CatalogFacetOption,
  CatalogFacetTrack,
  useCatalogFacetHover,
  useCatalogFacetMenus,
  useCatalogFacetTrackMenu,
} from './catalog-facets'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

afterEach(cleanup)

function Catalog() {
  const menu = useCatalogFacetMenus()
  const [selected, setSelected] = useState(false)
  return <>
    <input aria-label="Search records" defaultValue="ore" />
    <CatalogFacetTrack>
      <CatalogFacetMenu {...menu('elements')} label="Elements" count={Number(selected)} testId="elements">
        <CatalogFacetGrid>
          <CatalogFacetOption active={selected} label="Fire" onClick={() => setSelected(value => !value)} />
        </CatalogFacetGrid>
      </CatalogFacetMenu>
      <CatalogFacetMenu {...menu('types')} label="Types" count={0} testId="types">
        <CatalogFacetGrid>
          <CatalogFacetOption active={false} label="Ranged" onClick={() => {}} />
        </CatalogFacetGrid>
      </CatalogFacetMenu>
    </CatalogFacetTrack>
  </>
}

function MultiTrackCatalog() {
  return <>
    <CatalogFacetTrack>
      <CatalogFacetGroup label="Primary" testId="primary">
        <CatalogFacetChoice active={false} onClick={() => {}}>Alpha</CatalogFacetChoice>
      </CatalogFacetGroup>
    </CatalogFacetTrack>
    <CatalogFacetTrack>
      <CatalogFacetGroup label="Secondary" testId="secondary">
        <CatalogFacetChoice active={false} onClick={() => {}}>Beta</CatalogFacetChoice>
      </CatalogFacetGroup>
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

it('renders the finalized default panel frame, caret, and scroll container without URL preview parameters', async () => {
  render(<Catalog />)
  const trigger = screen.getByRole('button', { name: 'Elements' })
  fireEvent.click(trigger)
  const fire = await screen.findByRole('button', { name: 'Fire' })
  const panel = fire.closest<HTMLElement>('[data-catalog-facet-panel]')
  expect(panel).not.toBeNull()
  expect(panel?.hasAttribute('data-facet-preview')).toBe(false)
  expect(panel?.querySelector('.arkive-facet-caret > svg')).not.toBeNull()
  expect(panel?.querySelector('[data-catalog-facet-scroll]')).not.toBeNull()
  expect(panel?.querySelector('[data-catalog-facet-grid]')).not.toBeNull()
})

it('computes and clamps the caret position relative to the trigger center inside the panel bounds', async () => {
  render(<Catalog />)
  const trigger = screen.getByRole('button', { name: 'Elements' })
  trigger.getBoundingClientRect = () => ({ left: 100, right: 180, top: 20, bottom: 60, width: 80, height: 40, x: 100, y: 20, toJSON: () => ({}) })

  fireEvent.click(trigger)
  const fire = await screen.findByRole('button', { name: 'Fire' })
  const panel = fire.closest<HTMLElement>('[data-catalog-facet-panel]')!

  Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: 260 })
  Object.defineProperty(panel, 'clientWidth', { configurable: true, value: 258 })
  Object.defineProperty(panel, 'clientLeft', { configurable: true, value: 1 })
  panel.getBoundingClientRect = () => ({ left: 100, right: 360, top: 70, bottom: 200, width: 260, height: 130, x: 100, y: 70, toJSON: () => ({}) })

  fireEvent(window, new Event('resize'))
  // Trigger center is 140, panel border-left is 100, clientLeft is 1 => 39px.
  expect(panel.style.getPropertyValue('--facet-caret-x')).toBe('39px')

  // Simulate extreme collision shift where trigger center is left of the panel edge.
  panel.getBoundingClientRect = () => ({ left: 150, right: 410, top: 70, bottom: 200, width: 260, height: 130, x: 150, y: 70, toJSON: () => ({}) })
  fireEvent(window, new Event('resize'))
  expect(panel.style.getPropertyValue('--facet-caret-x')).toBe('18px')

  // Simulate extreme shift where trigger center is past the panel right edge.
  panel.getBoundingClientRect = () => ({ left: -200, right: 60, top: 70, bottom: 200, width: 260, height: 130, x: -200, y: 70, toJSON: () => ({}) })
  fireEvent(window, new Event('resize'))
  expect(panel.style.getPropertyValue('--facet-caret-x')).toBe('240px')
})

it('enforces mutual exclusion across multiple independent facet tracks', async () => {
  render(<MultiTrackCatalog />)
  fireEvent.click(screen.getByRole('button', { name: 'Primary' }))
  await screen.findByRole('button', { name: 'Alpha' })

  fireEvent.pointerEnter(screen.getByRole('button', { name: 'Secondary' }), { pointerType: 'mouse' })
  await screen.findByRole('button', { name: 'Beta' })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Alpha' })).toBeNull())
})

it('opens on mouse hover without stealing input focus, ignores touch hover events, and supports ArrowDown keyboard entry', async () => {
  render(<Catalog />)
  const search = screen.getByRole('textbox', { name: 'Search records' })
  const elements = screen.getByRole('button', { name: 'Elements' })

  // Touch pointerEnter must not hover-open the menu.
  fireEvent.pointerEnter(elements, { pointerType: 'touch' })
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()

  // Mouse hover opens without taking focus away from search input.
  search.focus()
  fireEvent.pointerEnter(elements, { pointerType: 'mouse' })
  await screen.findByRole('button', { name: 'Fire' })
  expect(document.activeElement).toBe(search)

  // Keyboard ArrowDown opens and moves focus into the first option, and Escape restores trigger focus.
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull())
  elements.focus()
  fireEvent.keyDown(elements, { key: 'ArrowDown' })
  const fire = await screen.findByRole('button', { name: 'Fire' })
  await waitFor(() => expect(document.activeElement).toBe(fire))
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull())
  expect(document.activeElement).toBe(elements)
})

it('suppresses layout-shift pointerenter under a stationary cursor until real pointer movement occurs', async () => {
  render(<>
    <button type="button">Collapse directory</button>
    <Catalog />
  </>)
  const collapse = screen.getByRole('button', { name: 'Collapse directory' })
  const elements = screen.getByRole('button', { name: 'Elements' })
  const types = screen.getByRole('button', { name: 'Types' })

  // Move to the collapse button and click it without moving the mouse afterwards.
  fireEvent.pointerMove(window, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerDown(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerUp(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.click(collapse, { clientX: 206, clientY: 102 })

  // Layout shifts a facet trigger underneath the stationary cursor at the same coordinates.
  fireEvent.pointerEnter(elements, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()

  // Moving through the suppressed trigger and leaving immediately must not flash it open.
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 206, clientY: 112 })
  fireEvent.pointerLeave(elements, { pointerType: 'mouse', clientX: 206, clientY: 140 })
  await new Promise(resolve => setTimeout(resolve, 110))
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()

  // Real pointer movement into another facet trigger opens immediately.
  fireEvent.pointerEnter(types, { pointerType: 'mouse', clientX: 300, clientY: 102 })
  await screen.findByRole('button', { name: 'Ranged' })

  // Dismiss and verify real movement inside a suppressed trigger opens after the dwell window.
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Ranged' })).toBeNull())
  fireEvent.pointerDown(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerUp(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerEnter(elements, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 180, clientY: 112 })
  await screen.findByRole('button', { name: 'Fire' })
})

it('cancels a pending suppressed hover-open timer on Escape or external pointerdown and stays closed while stationary', async () => {
  render(<>
    <button type="button">Collapse directory</button>
    <Catalog />
  </>)
  const collapse = screen.getByRole('button', { name: 'Collapse directory' })
  const elements = screen.getByRole('button', { name: 'Elements' })

  // Collapse shifts the trigger under the stationary pointer at (206, 102).
  fireEvent.pointerMove(window, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerDown(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.pointerUp(collapse, { pointerType: 'mouse', clientX: 206, clientY: 102 })
  fireEvent.click(collapse, { clientX: 206, clientY: 102 })
  fireEvent.pointerEnter(elements, { pointerType: 'mouse', clientX: 206, clientY: 102 })

  // Nudge 2px inside the trigger to start the 80ms dwell timer, then press Escape after 30ms.
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 208, clientY: 102 })
  await new Promise(resolve => setTimeout(resolve, 30))
  fireEvent.keyDown(document, { key: 'Escape' })

  // Wait past the 80ms dwell window with the pointer stationary at (208, 102).
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 208, clientY: 102 })
  await new Promise(resolve => setTimeout(resolve, 120))
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()

  // Another 2px nudge cancelled by clicking elsewhere before 80ms also stays closed.
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 210, clientY: 102 })
  await new Promise(resolve => setTimeout(resolve, 30))
  fireEvent.pointerDown(collapse, { pointerType: 'mouse', clientX: 40, clientY: 40 })
  await new Promise(resolve => setTimeout(resolve, 120))
  expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull()

  // Subsequent real pointer movement inside the trigger opens normally.
  fireEvent.pointerMove(elements, { pointerType: 'mouse', clientX: 180, clientY: 112 })
  await screen.findByRole('button', { name: 'Fire' })
})

function CustomTrackMenu() {
  const { open, onOpenChange } = useCatalogFacetTrackMenu('custom')
  const hover = useCatalogFacetHover({ open, onOpenChange })
  return <Popover open={open} onOpenChange={hover.handleOpenChange}>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-expanded={open}
        onPointerEnter={hover.handleTriggerPointerEnter}
        onPointerMove={hover.handleTriggerPointerMove}
        onPointerLeave={hover.handleTriggerPointerLeave}
        onPointerDown={hover.handleTriggerPointerDown}
        onClick={() => hover.handleOpenChange(!open)}
      >
        Custom
      </button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      onPointerEnter={hover.handleContentPointerEnter}
      onPointerLeave={hover.handleContentPointerLeave}
    >
      Custom body
    </PopoverContent>
  </Popover>
}

it('shares stationary-pointer suppression and Escape dwell cancellation with custom track popovers via useCatalogFacetHover', async () => {
  render(<>
    <button type="button">Collapse directory</button>
    <CatalogFacetTrack>
      <CatalogFacetGroup label="Weather" testId="weather">
        <CatalogFacetOption active={false} label="Rainy" onClick={() => {}} />
      </CatalogFacetGroup>
      <CustomTrackMenu />
    </CatalogFacetTrack>
  </>)
  const collapse = screen.getByRole('button', { name: 'Collapse directory' })
  const custom = screen.getByRole('button', { name: 'Custom' })

  // Park cursor at (750, 114), close with Escape, then trigger collapse via Enter without moving pointer.
  fireEvent.pointerMove(window, { pointerType: 'mouse', clientX: 750, clientY: 114 })
  fireEvent.keyDown(document, { key: 'Escape' })
  collapse.focus()
  fireEvent.keyDown(collapse, { key: 'Enter' })

  // Layout shift slides custom trigger underneath stationary cursor at (750, 114).
  fireEvent.pointerEnter(custom, { pointerType: 'mouse', clientX: 750, clientY: 114 })
  await new Promise(resolve => setTimeout(resolve, 140))
  expect(custom.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('Custom body')).toBeNull()

  // Nudge 2px inside trigger and cancel with Escape before 80ms dwell completes.
  fireEvent.pointerMove(custom, { pointerType: 'mouse', clientX: 752, clientY: 114 })
  await new Promise(resolve => setTimeout(resolve, 30))
  fireEvent.keyDown(document, { key: 'Escape' })
  await new Promise(resolve => setTimeout(resolve, 140))
  expect(custom.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('Custom body')).toBeNull()

  // Deliberate pointer movement opens normally.
  fireEvent.pointerMove(custom, { pointerType: 'mouse', clientX: 730, clientY: 120 })
  await screen.findByText('Custom body')
  expect(custom.getAttribute('aria-expanded')).toBe('true')
})

it('shares single-open mutual exclusion between CatalogFacetGroup and useCatalogFacetTrackMenu', async () => {
  const OriginalResizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver
  try {
    render(<CatalogFacetTrack>
      <CatalogFacetGroup label="Weather" testId="weather">
        <CatalogFacetOption active={false} label="Rainy" onClick={() => {}} />
      </CatalogFacetGroup>
      <CustomTrackMenu />
    </CatalogFacetTrack>)
    fireEvent.click(screen.getByRole('button', { name: 'Weather' }))
    await screen.findByRole('button', { name: 'Rainy' })
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await screen.findByText('Custom body')
    expect(screen.queryByRole('button', { name: 'Rainy' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Weather' }))
    await screen.findByRole('button', { name: 'Rainy' })
    expect(screen.queryByText('Custom body')).toBeNull()
  } finally {
    globalThis.ResizeObserver = OriginalResizeObserver
  }
})
