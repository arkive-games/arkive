import assert from 'node:assert/strict'

export async function categoryFrames(categories, reduced) {
  const selection = await categories.evaluateAll(async (nodes, reduced) => {
    const pair = nodes.slice(0, 2)
    const transitions = pair.flatMap(node => node.getAnimations({ subtree: true }))
      .filter(animation => ['color', 'background-color'].includes(animation.transitionProperty))
    const durations = [...new Set(transitions.map(animation => animation.effect.getTiming().duration))]
    const snapshot = () => pair.map(node => [node.getAttribute('aria-pressed'), getComputedStyle(node).backgroundColor,
      getComputedStyle(node.querySelector('.nsh-run, .line') ?? node).color,
      getComputedStyle(node.lastElementChild.querySelector('.nsh-run, .line') ?? node.lastElementChild).color])
    if (reduced) {
      if (durations.some(duration => duration > 0.01)) throw new Error('Category motion was not reduced')
      await Promise.all(transitions.map(animation => animation.finished))
      await new Promise(requestAnimationFrame)
      const first = snapshot()
      await new Promise(requestAnimationFrame)
      return [first, snapshot()]
    }
    if (durations.length !== 1 || durations[0] !== 200) throw new Error(`Unexpected duration: ${durations}`)
    const frames = [0, 25, 50, 100, 150, 200].map(time => {
      for (const animation of transitions) {
        animation.pause()
        animation.currentTime = time
      }
      return snapshot()
    })
    for (const animation of transitions) animation.finish()
    return frames
  }, reduced)
  if (reduced) assert.deepEqual(selection[0], selection[1])
  return selection
}
