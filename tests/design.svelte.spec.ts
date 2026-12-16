import { expect, test } from 'vitest'
import { mount, tick, unmount } from 'svelte'
import { required } from '../src/required.ts'
import Gallery from '../src/ui/preview/Gallery.svelte'

async function preview(run: (root: HTMLElement) => Promise<void>) {
  const target = document.createElement('div')
  document.body.append(target)
  const gallery = mount(Gallery, { target })
  try {
    await tick()
    await run(target)
  } finally {
    await unmount(gallery)
    target.remove()
  }
}

test('scale reflows every control group, preserves touch targets and leaves the scene alone', async () => {
  await preview(async (root) => {
    const scale = required(root.querySelector<HTMLInputElement>('input[type=range]'))
    const view = required(root.querySelector('section'))
    for (const width of [288, 358, 728]) {
      root.style.width = width + 'px'
      required(root.querySelector<HTMLInputElement>('input[value=Flight]')).click()
      await tick()
      const sceneHeight = required(root.querySelector('svg[viewBox="0 0 640 180"]')).getBoundingClientRect()
        .height
      for (const radio of root.querySelectorAll<HTMLInputElement>('[aria-label=Preview] input')) {
        radio.click()
        await tick()
        let previous = 0
        for (const size of [80, 100, 130, 160]) {
          scale.value = String(size)
          scale.dispatchEvent(new Event('input', { bubbles: true }))
          await tick()
          const font = parseFloat(getComputedStyle(view).fontSize)
          expect(font).toBeGreaterThan(previous)
          previous = font
          expect(view.scrollWidth).toBeLessThanOrEqual(width)
          expect(root.scrollWidth).toBeLessThanOrEqual(width)
          for (const control of root.querySelectorAll('button,input')) {
            const rect = control.getBoundingClientRect()
            expect(Math.min(rect.width, rect.height), control.outerHTML.slice(0, 100)).toBeGreaterThanOrEqual(
              44,
            )
          }
          if (radio.value === 'Flight') {
            const scene = required(view.querySelector('svg[viewBox="0 0 640 180"]'))
            expect(scene.getBoundingClientRect().height).toBe(sceneHeight)
          }
        }
      }
    }
  })
})

test('flight controls stay operable after scaling and switching examples', async () => {
  await preview(async (root) => {
    const click = async (label: string) => {
      const control = required(
        Array.from(root.querySelectorAll<HTMLElement>('button,input[type=radio]')).find(
          (el) =>
            el.getAttribute('aria-label') === label ||
            el.getAttribute('value') === label ||
            el.innerText?.trim() === label,
        ),
        label,
      )
      control.click()
      await tick()
    }
    const throttle = required(root.querySelector<HTMLInputElement>('section input[type=range]'))
    await click('Full')
    expect(throttle.value).toBe('100')
    await click('Pause')
    expect(throttle.disabled).toBe(true)
    await click('Resume')
    await click('Locked')
    expect(root.innerText).toContain('Stage 2')
    await click('Unlock staging')
    await click('Stage')
    expect(root.innerText).toContain('Stage 1')
    await click('VAB')
    await click('Move Parachute down')
    expect(root.innerText.indexOf('Inline separator')).toBeLessThan(root.innerText.indexOf('Parachute'))
    await click('Systems')
    await click('Sandbox')
    await click('Create solar system')
    expect(root.innerText).toContain('Kepler · Sandbox')
    await click('Flight')
    expect(root.innerText).toContain('Stage 1')
  })
})
