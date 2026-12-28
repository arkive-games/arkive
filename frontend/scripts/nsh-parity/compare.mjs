import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export function compareState(expected, actual) {
  for (const field of ['key', 'fixture', 'fonts', 'camera', 'layers', 'tiles', 'text', 'geometry', 'transitions']) {
    assert.ok(Object.hasOwn(expected, field), `missing reference ${field}`)
    assert.deepEqual(actual[field], expected[field], `mismatched ${field}`)
  }
}

export function comparePixels({ before, after, width, height }) {
  const pixels = width * height
  if (!pixels || before.length !== pixels * 4 || after.length !== pixels * 4) throw new Error('mismatched dimensions')
  let exact = 0
  let changed = 0
  let maximum = 0
  const bounds = [width, height, 0, 0]
  for (let offset = 0; offset < before.length; offset += 4) {
    let delta = 0
    for (let channel = 0; channel < 4; channel++) {
      delta = Math.max(delta, Math.abs(before[offset + channel] - after[offset + channel]))
    }
    if (!delta) continue
    maximum = Math.max(maximum, delta)
    const column = (offset / 4) % width
    const row = Math.floor(offset / 4 / width)
    bounds[0] = Math.min(bounds[0], column)
    bounds[1] = Math.min(bounds[1], row)
    bounds[2] = Math.max(bounds[2], column)
    bounds[3] = Math.max(bounds[3], row)
    exact++
    if (delta > 16) changed++
    after.set([255, delta > 16 ? 0 : 180, 80, 255], offset)
  }
  return { pixels, exact, changed, maximum, bounds: exact ? bounds : null, ratio: changed / pixels, withinLimit: changed / pixels <= 0.001 }
}

export async function compareImage(page, reference, actual, viewport, scale, output, crop) {
  const { overlay, ...report } = await page.evaluate(async ({ before, after, width, height, area, comparator }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    async function decode(encoded) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + encoded
      await image.decode()
      if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('mismatched viewport')
      context.clearRect(0, 0, width, height)
      context.drawImage(image, 0, 0)
      return context.getImageData(...area)
    }
    const old = await decode(before)
    const current = await decode(after)
    const result = Function(`return (${comparator})`)()({ before: old.data, after: current.data, width: current.width, height: current.height })
    canvas.width = current.width
    canvas.height = current.height
    context.putImageData(current, 0, 0)
    return { ...result, overlay: result.exact ? canvas.toDataURL().split(',')[1] : null }
  }, {
    before: reference.toString('base64'), after: actual.toString('base64'),
    area: (crop ?? [0, 0, viewport.width, viewport.height]).map(value => Math.round(value * scale)),
    width: Math.round(viewport.width * scale), height: Math.round(viewport.height * scale), comparator: comparePixels.toString(),
  })
  if (overlay) writeFileSync(output, Buffer.from(overlay, 'base64'))
  return report
}

export async function compareCapture(page, expected, actual, directory, name) {
  const reference = readFileSync(join(directory, 'react', name + '.png'))
  assert.equal(digest(reference), expected.image, 'reference image changed')
  const report = await compareImage(page, reference, actual.image, expected.key.viewport, expected.key.scale, join(directory, `${name}-diff.png`))
  compareState(expected, actual)
  return report
}
