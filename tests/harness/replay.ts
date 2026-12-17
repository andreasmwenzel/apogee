// Did this change alter how ships fly? Fly the same missions before and after and compare every
// command, event and checkpoint. A difference is a question for the author. Intended physics
// changes will show up here too.
import { added, changes, describe, flyRevision, flyWorkingTree, git } from './revisions.ts'

const ref = process.argv[2] ?? git('merge-base', 'HEAD', 'origin/main')
const before = flyRevision(ref)
const after = flyWorkingTree()
console.log(`Comparing the working tree with ${git('log', '-1', '--format=%h %s', ref)}`)

const fields = new Set<string>()
for (const mission of after.missions) {
  const old = before.missions.find(({ name }) => name === mission.name)
  if (mission.error) {
    process.exitCode = 1
    console.log(`FAILED     ${mission.name}\n  ${mission.error}`)
    if (old?.error) console.log(`  It also fails in the older revision: ${old.error}`)
  }
  if (!old) continue
  let first: string | undefined
  for (let i = 0; i < Math.max(old.entries.length, mission.entries.length) && !first; i++) {
    const [a, b] = [old.entries[i], mission.entries[i]]
    if (!a || !b || a.label !== b.label) {
      first = `tick ${(b ?? a).tick}: ${a?.label ?? 'nothing'} -> ${b?.label ?? 'nothing'}`
      break
    }
    const all = changes(a, b)
    for (const change of all.filter(added)) fields.add(change.path)
    const different = all.filter((change) => !added(change))
    if (different.length) {
      const shown = different.slice(0, 6).map((change) => '\n  ' + describe(change))
      const more = different.length > 6 ? `\n  and ${different.length - 6} more` : ''
      first = `tick ${b.tick}, ${b.label}${shown.join('')}${more}`
    }
  }
  if (first) {
    process.exitCode = 1
    console.log(`DIFFERENT  ${mission.name}\n  First at ${first}`)
  } else if (!mission.error) console.log(`same       ${mission.name} (${mission.entries.length} records)`)
}
if (fields.size) console.log('New saved fields, not counted as differences: ' + [...fields].join(', '))
