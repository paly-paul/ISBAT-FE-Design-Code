// Copies the ISMIS page docs (erp-docs/ismis-docs/content/*.js) into the app
// for the "How this page works" help panel.
//
//   node scripts/sync-help.mjs [docs-content-dir] [--only <route> ...]
//
// - public/help/<module>/<section>/<page>.json — one file per documented page,
//   in folders named after the menu (menu-response.txt), fetched when the help
//   panel opens (kept out of the JS bundle). A page that isn't in the menu is
//   skipped.
// - src/help/manifest.json — each page's route and its help file, so the help
//   button only shows on those pages.
//
// The docs live in their own repo (university_erp/docs/erp-docs), which the
// GitLab build can't see — so run this whenever the docs change and commit
// the output.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { menuPages, slugify } from './menu-tree.mjs'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')

const args = process.argv.slice(2)
const onlyAt = args.indexOf('--only')
const only = onlyAt >= 0 ? args.slice(onlyAt + 1) : null
const contentDir = path.resolve(root, (onlyAt === 0 ? undefined : args[0]) ?? 'erp-docs/ismis-docs/content')

if (!fs.existsSync(contentDir)) {
  console.error(`Docs folder not found: ${contentDir}`)
  process.exit(1)
}

// Page route → its place in the menu, e.g. /academic/intake-master →
// academic/academic-core/intake-master.
const menu = JSON.parse(fs.readFileSync(path.join(root, 'menu-response.txt'), 'utf8'))
const menuPlace = new Map()
for (const p of menuPages(menu.data ?? menu)) {
  if (!menuPlace.has(p.url)) menuPlace.set(p.url, p.names.map(slugify).join('/'))
}

const files = new Map()   // help file → its content
const manifest = {}       // route → help file
for (const file of fs.readdirSync(contentDir).filter(f => f.endsWith('.js')).sort()) {
  const doc = require(path.join(contentDir, file))
  const url = String(doc.url ?? '').replace(/\/+$/, '')
  if (!url.startsWith('/')) { console.warn(`Skipped ${file}: no url`); continue }
  if (only && !only.includes(url)) continue
  const place = menuPlace.get(url.toLowerCase())
  if (!place) { console.warn(`Skipped ${file}: ${url} is not in menu-response.txt`); continue }
  if (files.has(place)) { console.error(`Two pages would share ${place}.json: ${files.get(place).url} and ${url}`); process.exit(1) }

  const out = {
    url,
    purpose: doc.purpose ?? [],
    features: (doc.features ?? []).map(f => ({
      title: f.title,
      description: f.description ?? '',
      steps: f.steps ?? [],
      validations: f.validations ?? [],
    })),
    constraints: doc.constraints ?? [],
  }
  files.set(place, out)
  manifest[url] = `${place}.json`
}

if (only) for (const r of only) if (!manifest[r]) console.warn(`No help added for ${r}`)

const outDir = path.join(root, 'public', 'help')
fs.rmSync(outDir, { recursive: true, force: true })
for (const [place, out] of files) {
  const target = path.join(outDir, `${place}.json`)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n')
}

fs.mkdirSync(path.join(root, 'src', 'help'), { recursive: true })
fs.writeFileSync(path.join(root, 'src', 'help', 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`Help synced: ${files.size} page${files.size === 1 ? '' : 's'}`)
