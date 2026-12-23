// Copies the ISMIS page docs (erp-docs/ismis-docs/content/*.js) into the app
// for the "How this page works" help panel.
//
//   node scripts/sync-help.mjs [docs-content-dir] [--only <route> ...]
//
// - public/help/<route>.json — one file per documented page, fetched when
//   the help panel opens (kept out of the JS bundle).
// - src/help/manifest.json — the routes that have help, so the help button
//   only shows on those pages.
//
// The docs live in their own repo (university_erp/docs/erp-docs), which the
// GitLab build can't see — so run this whenever the docs change and commit
// the output.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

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

const outDir = path.join(root, 'public', 'help')
fs.rmSync(outDir, { recursive: true, force: true })

const routes = []
for (const file of fs.readdirSync(contentDir).filter(f => f.endsWith('.js')).sort()) {
  const doc = require(path.join(contentDir, file))
  const url = String(doc.url ?? '').replace(/\/+$/, '')
  if (!url.startsWith('/')) { console.warn(`Skipped ${file}: no url`); continue }
  if (only && !only.includes(url)) continue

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
  const target = path.join(outDir, `${url}.json`)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n')
  routes.push(url)
}

if (only) for (const r of only) if (!routes.includes(r)) console.warn(`No doc found for ${r}`)

fs.mkdirSync(path.join(root, 'src', 'help'), { recursive: true })
fs.writeFileSync(path.join(root, 'src', 'help', 'manifest.json'), JSON.stringify(routes, null, 2) + '\n')
console.log(`Help synced: ${routes.length} page${routes.length === 1 ? '' : 's'}`)
