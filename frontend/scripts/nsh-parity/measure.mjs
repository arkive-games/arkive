export async function measure() {
  document.querySelectorAll('img').forEach(image => { image.loading = 'eager' })
  await Promise.all([...document.images].map(image => image.decode()))
  await document.fonts.ready
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const geometry = []
  const text = []
  const rect = box => [box.x, box.y, box.width, box.height]
  const visible = box => box.width && box.height && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth
  for (const node of document.querySelectorAll('button, a, input, img, svg, canvas, [role], .catalog-game-card')) {
    const box = node.getBoundingClientRect()
    if (!visible(box)) continue
    const style = getComputedStyle(node)
    geometry.push([node.tagName, node.getAttribute('aria-label'), rect(box), style.objectFit, style.objectPosition, style.zIndex])
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = new Range()
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.data.trim() || !visible(node.parentElement.getBoundingClientRect())) continue
    const style = getComputedStyle(node.parentElement)
    const lines = []
    let offset = 0
    for (const character of node.data) {
      range.setStart(node, offset)
      offset += character.length
      range.setEnd(node, offset)
      const box = range.getBoundingClientRect()
      if (!box.height) continue
      if (lines.at(-1)?.top !== box.top) lines.push({ top: box.top, content: '' })
      lines.at(-1).content += character
    }
    if (lines.length) text.push([style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, lines])
  }
  const search = document.querySelector('.catalog-search input')
  const map = window.__glMap
  return {
    geometry, text,
    camera: map ? { ...map.getCenter(), zoom: map.getZoom() } : null,
    layers: [...document.querySelectorAll('[data-testid^="subtype-toggle-"][aria-pressed=true]')].map(node => node.dataset.testid.slice(15)),
    state: {
      path: location.pathname + location.hash, port: location.port, locale: document.documentElement.lang,
      dark: document.documentElement.classList.contains('dark'), viewport: { width: innerWidth, height: innerHeight },
      scale: devicePixelRatio, focus: document.activeElement === search, value: search?.value ?? null,
      cards: [...document.querySelectorAll('.catalog-game-link')].map(link => link.href),
    },
  }
}
