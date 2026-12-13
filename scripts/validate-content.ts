import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateContent } from '../src/content/validate.ts'

const root = fileURLToPath(new URL('../content/', import.meta.url))
const errors: string[] = []

const load = (dir: string): unknown[] =>
  readdirSync(join(root, dir))
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(join(root, dir, f), 'utf8')) as unknown]
      } catch (e) {
        errors.push(`${dir}/${f}: invalid JSON (${(e as Error).message})`)
        return []
      }
    })

const tracks = load('tracks')
const concepts = load('concepts')
errors.push(...validateContent(tracks, concepts))

if (errors.length) {
  console.error(`Content invalid (${errors.length}):\n` + errors.map((e) => `  - ${e}`).join('\n'))
  process.exit(1)
}
console.log(`Content OK: ${tracks.length} track(s), ${concepts.length} concept(s)`)
