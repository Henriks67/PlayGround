import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const project = resolve(process.cwd())
const directory = resolve(project, 'dist')
const runtime = process.env.RUNTIME_DIR
const metadataDir = process.env.OPENCODE_WEB_DIR
if (!runtime || !metadataDir) throw new Error('RUNTIME_DIR and OPENCODE_WEB_DIR are required.')
if (!existsSync(join(directory, 'index.html'))) throw new Error(`Static build is missing ${join(directory, 'index.html')}`)

mkdirSync(metadataDir, { recursive: true })
const { start } = await import(pathToFileURL(join(runtime, 'scripts/default-start.mjs')).href)
await start(directory)
writeFileSync(join(metadataDir, 'deployment-output.json'), JSON.stringify({ project, directory }))
console.log(`Serving ${directory} on port ${process.env.PORT || 3000}`)
