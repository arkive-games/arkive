export function mobileFrames(trigger, phase, reduced, rasterizeFill = false) {
  return trigger.evaluate(async (button, { phase, reduced, rasterizeFill }) => {
    await new Promise(requestAnimationFrame)
    const sheet = document.querySelector('.home-sheet, [data-testid=mobile-sheet], .mobile-sheet')
    const icon = button.firstElementChild
    const targets = phase === 'press' ? [button] : phase === 'exit' ? [button, icon] : [button, icon, sheet]
    const canvas = rasterizeFill && document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const fill = color => {
      if (!canvas) return color
      canvas.fillStyle = '#fcfcfc'
      canvas.fillRect(0, 0, 1, 1)
      canvas.fillStyle = color
      canvas.fillRect(0, 0, 1, 1)
      return [...canvas.getImageData(0, 0, 1, 1).data]
    }
    const snapshot = () => targets.map(target => {
      const style = getComputedStyle(target)
      const matrix = new DOMMatrix(style.transform)
      return [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f, style.opacity,
        target === sheet ? style.transformOrigin : null, target === button ? fill(style.backgroundColor) : null]
    })
    if (reduced) {
      for (let frame = 0; frame < 5; frame++) {
        const pending = targets.flatMap(target => target.getAnimations())
        if (!pending.length) return [snapshot()]
        if (pending.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Mobile motion was not reduced')
        await new Promise(requestAnimationFrame)
      }
      throw new Error('Mobile transition still running')
    }
    const animations = targets.flatMap(target => target.getAnimations())
    const timing = animations.map(item => {
      item.pause()
      const { duration, easing } = item.effect.getTiming()
      return [item.transitionProperty ?? 'sheet', duration, easing]
    }).sort()
    const times = phase === 'interrupt' ? [0, 50, 100] : [0, 50, 100, 200, 300, 400, 450]
    const frames = times.map(time => {
      for (const item of animations) item.currentTime = time
      return snapshot()
    })
    if (phase !== 'interrupt') for (const item of animations) item.finish()
    return { timing, frames }
  }, { phase, reduced, rasterizeFill })
}
