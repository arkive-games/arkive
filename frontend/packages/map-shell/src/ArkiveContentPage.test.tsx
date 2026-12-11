// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ArkiveContentPage, type ArkiveContentPageProps } from "./ArkiveContentPage"
import { ArkiveEncyclopediaWorkspace } from "./ArkiveEncyclopediaWorkspace"
import { useLayoutEffect, useRef } from 'react'

let mobile = false
beforeEach(() => {
  mobile = false
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return query.includes("max-width") ? mobile : false
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function page(over: Partial<ArkiveContentPageProps> = {}) {
  return (
    <ArkiveContentPage footer={<footer>Footer</footer>} title="Puppets" heading {...over}>
      {over.children ?? <article>Result</article>}
    </ArkiveContentPage>
  )
}

describe("ArkiveContentPage", () => {
  it.each([[true, 0], [false, 500]] as const)("with resetScroll=%s respects the declared scroll owner", (resetScroll, expected) => {
    function RestoringChild() {
      const ref = useRef<HTMLDivElement>(null)
      useLayoutEffect(() => {
        ref.current!.closest<HTMLElement>('[data-content-scroll]')!.scrollTop = 500
      }, [])
      return <div ref={ref}>Loaded category</div>
    }
    const api = render(page({ resetScroll, children: <RestoringChild /> }))
    expect(api.container.querySelector('[data-content-scroll]')!.scrollTop).toBe(expected)
  })

  it("keeps catalogue controls and a single heading outside the results scroller", () => {
    const api = render(page({ width: "wide", toolbar: <input aria-label="Search" />, filterLabel: "Filters" }))
    const scroller = api.container.querySelector("[data-content-scroll]")!
    const toolbar = api.container.querySelector("[data-content-toolbar]")!
    expect(toolbar.contains(api.getByLabelText("Search"))).toBe(true)
    expect(scroller.contains(api.getByLabelText("Search"))).toBe(false)
    expect(toolbar.contains(api.container.querySelector("h1"))).toBe(true)
    expect(api.container.querySelectorAll("h1")).toHaveLength(1)
    expect(scroller.contains(api.container.querySelector("article"))).toBe(true)
    expect(toolbar.className).toContain("max-h-[50%]")
    expect(api.container.querySelector("main")!.className).toContain("arkive-content-wide-data")
    // The filters fold on phones behind the shared disclosure.
    expect(api.getByTestId("filter-disclosure-toggle").textContent).toContain("Filters")
  })

  it("renders a lead-only toolbar with no filter toggle", () => {
    const api = render(page({ toolbarLead: <aside>Tabs</aside> }))
    expect(api.container.querySelector("[data-content-toolbar]")!.contains(api.getByText("Tabs"))).toBe(true)
    expect(api.queryByTestId("filter-disclosure-toggle")).toBeNull()
    expect(api.container.querySelectorAll("h1")).toHaveLength(1)
  })

  it("scrolls the heading with the content on pages without a toolbar", () => {
    const api = render(page())
    expect(api.container.querySelector("[data-content-toolbar]")).toBeNull()
    expect(api.container.querySelector("main")!.contains(api.container.querySelector("h1"))).toBe(true)
  })

  it("resets on a changed result scope but keeps reading position for card edits", () => {
    const api = render(page({ resultsKey: "all", children: <article>Level 1</article> }))
    const scroller = api.container.querySelector<HTMLDivElement>("[data-content-scroll]")!
    scroller.scrollTop = 200
    api.rerender(page({ resultsKey: "all", children: <article>Level 30</article> }))
    expect(scroller.scrollTop).toBe(200)
    api.rerender(page({ resultsKey: "red", children: <article>Level 30</article> }))
    expect(scroller.scrollTop).toBe(0)
  })

  it.each([true, false])("offers back-to-top once the column has scrolled (phone: %s)", (phone) => {
    mobile = phone
    const api = render(page({ backToTopLabel: "Back to top" }))
    const scroller = api.container.querySelector<HTMLDivElement>("[data-content-scroll]")!
    expect(api.queryByTestId("content-back-to-top")).toBeNull()
    scroller.scrollTop = 800
    act(() => {
      fireEvent.scroll(scroller)
    })
    expect(api.getByTestId("content-back-to-top").getAttribute("aria-label")).toBe("Back to top")
  })

  it("keeps the footer to desktop when asked", () => {
    const api = render(page({ hideMobileFooter: true }))
    expect(api.getByText("Footer").parentElement!.className).toBe("hidden md:block")
  })

  it("composes the encyclopedia workspace inside a single-edge stable scroller with shared gutter gap", () => {
    const api = render(page({
      children: (
        <ArkiveEncyclopediaWorkspace
          groups={[{ key: "wiki", label: "Encyclopedia", entries: [{ key: "/items", label: "Items", icon: <span aria-hidden>I</span> }] }]}
          active="/items"
          label="Encyclopedia"
          collapsed
          onCollapsedChange={() => {}}
          collapseLabel="Collapse"
          expandLabel="Expand"
          renderLink={(entry, className, children) => <a href={entry.key} className={className}>{children}</a>}
        >
          <article>Result</article>
        </ArkiveEncyclopediaWorkspace>
      ),
    }))
    const scroller = api.container.querySelector("[data-content-scroll]")!
    const column = api.container.querySelector("main.arkive-content-column")!
    const workspace = api.container.querySelector("[data-encyclopedia-workspace]")!
    expect(scroller.className).toContain("[scrollbar-gutter:stable]")
    expect(column.contains(workspace)).toBe(true)
    expect(workspace.className).toContain("lg:gap-[var(--arkive-encyclopedia-desktop-gutter)]")
    expect(workspace.getAttribute("data-collapsed")).toBe("true")
  })
})
