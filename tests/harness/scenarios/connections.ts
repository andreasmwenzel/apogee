// A passive assembly is a forest rooted at the carrier. Recipes can be
// joined in any order. Resolve references once before the first room tick.
export interface Joint {
  name: string
  parent?: string
  separator: number
}

export function connectModules<T extends Joint>(modules: readonly T[]) {
  const index = new Map<string, number>()
  for (const [i, m] of modules.entries()) {
    if (!m.name.trim() || index.has(m.name)) throw Error('Duplicate or empty mount: ' + m.name)
    index.set(m.name, i)
  }
  const links = modules.map((m) => {
    const parent = m.parent === undefined ? -1 : index.get(m.parent)
    if (parent === undefined) throw Error('Unknown parent for ' + m.name)
    return { ...m, parent }
  })
  const done = new Set<number>()
  for (let i = 0; i < links.length; i++) {
    const path = new Set<number>()
    for (let j = i; j !== -1 && !done.has(j); j = links[j].parent) {
      if (path.has(j)) throw Error('Cycle at ' + links[j].name)
      path.add(j)
    }
    for (const j of path) done.add(j)
  }
  return links
}
