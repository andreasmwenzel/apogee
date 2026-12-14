// Assemble the reference vehicle through the real controls for flight tests.
export const referenceStack = [
  'category-pod',
  'fit-pod-scout',
  'category-tank',
  'fit-tank-t-64',
  'category-engine',
  'fit-engine-vector',
  'category-boost',
  'fit-boost-twin-18',
  'category-fins',
  'fit-fins-swept',
  'category-upper',
  'fit-upper-meridian',
]
export async function assemble(page) {
  await page.evaluate(
    (actions) => {
      for (const action of actions) {
        const b = document.querySelector('#hud [data-do="' + action + '"]')
        if (!b || b.disabled) throw Error('Cannot assemble ' + action)
        b.click()
      }
    },
    [...referenceStack, 'pad'],
  )
}
