// Reads the saved menu (menu-response.txt). Shared by menu-routes.mjs and
// sync-help.mjs.

// "NCHE & Guild Payment" → "nche-and-guild-payment",
// "Student Attendance %" → "student-attendance-percent".
export function slugify(name) {
  return name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')            // "Registrar's Desk" → "registrars-desk"
    .replace(/&/g, ' and ')
    .replace(/%/g, ' percent ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// Every leaf page (a node with a url), with the names of its ancestors.
export function menuPages(menu) {
  const pages = []
  ;(function walk(nodes, trail) {
    for (const n of nodes ?? []) {
      const names = [...trail, n.name]
      if (n.url) pages.push({ names, url: normaliseUrl(n.url) })
      walk(n.children, names)
    }
  })(menu, [])
  return pages
}

// Same rules as the app's normalizeHref (usePagePermissions.ts): an absolute
// url is used as-is; a relative one sits under its module's lower-cased name.
function normaliseUrl(url) {
  return '/' + url.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
}
