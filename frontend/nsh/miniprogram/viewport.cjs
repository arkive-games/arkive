'use strict'

module.exports = function viewport(info) {
  const { windowWidth, windowHeight, screenWidth, screenHeight, screenTop, safeArea } = info
  const full = { width: windowWidth, height: windowHeight, left: 0, top: 0 }
  if (!safeArea || !Number.isFinite(screenWidth) || !Number.isFinite(screenHeight)) return full
  const origin = screenTop ?? (windowHeight === screenHeight ? 0 : undefined)
  const { left, top, right, bottom } = safeArea
  if (![origin, left, top, right, bottom].every(Number.isFinite) || origin < 0 ||
      left < 0 || top < 0 || right > screenWidth || bottom > screenHeight ||
      right <= left || bottom <= top || origin >= bottom) return full
  const start = Math.max(0, top - origin)
  const end = Math.min(windowHeight, bottom - origin)
  if (end <= start) return full
  const horizontal = windowWidth === screenWidth
  return {
    left: horizontal ? left : 0,
    top: start,
    width: horizontal ? right - left : windowWidth,
    height: end - start,
  }
}
