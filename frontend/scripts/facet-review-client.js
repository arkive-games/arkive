const params = new URLSearchParams(location.search)
const frame = params.get('compareFrame') === '1'
const theme = params.get('theme')
const html = document.documentElement
const variant = html.dataset.facetReview
if (frame) html.dataset.reviewFrame = ''
const copy = await (await fetch('/__facet-review/copy.json')).json()
const label = document.createElement('aside')
label.className = 'facet-review-label'
const name = document.createElement('strong'), count = document.createElement('output'), back = document.createElement('a')
back.href = '/facet-compare'
label.append(name, count)
if (!frame) label.append(back)
document.body.append(label)
const sync = () => {
  const c = copy[html.lang] ?? copy['zh-CN']
  name.textContent = variant + ' · ' + c.names['ABC'.indexOf(variant)]
  back.textContent = c.back
  const list = document.querySelector('.handbook-grid[data-section=creatures]')
  count.textContent = list ? c.matches + ' ' + (list.children.length - 1) : ''
  if (theme === 'dark' || theme === 'light') html.classList.toggle('dark', theme === 'dark')
}
// Observe the game tree, not the external preview label. Open exactly once;
// Escape, hover, outside clicks and subsequent changes belong to the game.
let opened = false
const update = () => {
  const trigger = document.querySelector('[data-testid=review-classification]')
  if (!opened && trigger) {
    opened = true
    if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click()
  }
  sync()
}
new MutationObserver(update).observe(document.getElementById('root'), { childList:true, subtree:true, characterData:true })
update()
