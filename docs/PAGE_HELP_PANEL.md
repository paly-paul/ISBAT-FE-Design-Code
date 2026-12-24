# Page help panel ("How this page works")

A link on the right of the page header that opens a side panel explaining the page: its purpose, features (with steps and validations) and constraints. To add help to a page, reuse the shared `PageHelpButton` component; please don't build another one.

Working example: [Session Movement](../src/app/academic/session-movement/page.tsx).

## Add help to a page

You need a local copy of the docs repo (`university_erp/docs/erp-docs` on GitLab), and the page must have a doc in `ismis-docs/content/`.

### 1. Sync the page's doc

Run this from the frontend project root, in PowerShell:

```bash
node scripts/sync-help.mjs <path-to>/erp-docs/ismis-docs/content --only /academic/session-movement /academic/your-page
```

**List every route that should have help, not just the new one.** The script rebuilds the whole help folder on each run, so any page left out loses its help. The current routes are in [manifest.json](../src/help/manifest.json). Without `--only`, the script syncs every documented page.

In Git Bash, put `MSYS_NO_PATHCONV=1` in front of the command. Otherwise it turns the routes into Windows paths.

### 2. Add the link to the page header

It always sits on the right of `.pg-hdr`. On a page with no header buttons, add it as the last item:

```tsx
import { PageHelpButton } from '@/components/HelpPanel'

<div className="pg-hdr">
  <div>
    <div className="pg-title">Your Page</div>
    <div className="pg-sub">Short description</div>
  </div>
  <PageHelpButton />
</div>
```

If the page already has header buttons, group them and put the link first, so it sits to their left (see [Intake Master](../src/app/academic/intake-master/page.tsx)):

```tsx
<div className="flex items-center gap-[10px] flex-wrap">
  <PageHelpButton />
  <button className="btn btn-primary">New Item</button>
</div>
```

It takes no props, because it works out the page from the URL.

### 3. Check and commit

Open the page, click the button and read through the text, since users will see it exactly as written. Then commit these together:

- the page
- `public/help/`
- `src/help/manifest.json`

## How it works

1. The script converts each ISMIS doc into a JSON file and lists each page's route and file in `src/help/manifest.json`. Folders follow the menu in `menu-response.txt`: `public/help/<module>/<section>/<page>.json`, for example `public/help/academic/academic-core/intake-master.json`.
2. `PageHelpButton` shows only if the current route is in the manifest.
3. Clicking it opens `HelpPanel`, which fetches that page's JSON. No backend API is involved.

| Piece | Purpose | Change it when adding a page? |
|---|---|---|
| `PageHelpButton` in [HelpPanel.tsx](../src/components/HelpPanel.tsx) | The button | No, just use it in the page |
| `HelpPanel` in the same file | The side panel, with loading, error and retry states | No, the shared [Header](../src/components/Header.tsx) renders it |
| [pageHelp.ts](../src/lib/pageHelp.ts) | Shared open/closed state | No |
| `.pg-help-btn` and `.help-*` styles in [globals.css](../src/app/globals.css) | Button and panel styling | No |
| [sync-help.mjs](../scripts/sync-help.mjs) | Creates the JSON files and manifest, in the menu's hierarchy | No, just run it |

## Changing the help text

Edit the doc in the docs repo, then sync, commit and deploy again. Don't edit the files in `public/help/` directly, because the next sync overwrites them.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| The button doesn't appear | The route isn't in the manifest. Sync it, and check that the doc's `url` matches the page's URL in `menu-response.txt`. |
| The script prints `No help added for ...` | No doc has that `url`, or the page was skipped (see the next row). Check the route's spelling. In Git Bash, also check the `MSYS_NO_PATHCONV=1` prefix. |
| The script prints `... is not in menu-response.txt` | The page isn't in the saved menu, so it has no place in the hierarchy. Update `menu-response.txt` if the page has since been added to the menu. |
| The script prints `Docs folder not found` | The path to `ismis-docs/content` is wrong. |
| Another page lost its help | It was left out of `--only`. Run the sync again with every route listed. |
| The panel shows twice | `<HelpPanel />` was added to the page. Remove it and keep only `<PageHelpButton />`. |

Pages with an ID in the URL aren't supported yet, because routes are matched exactly.
