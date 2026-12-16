# Level Up Chrome extension

A side panel for https://levelup.michaelwittstock.com. Three tabs:

- **Today:** one task at a time from the Notion Tasks list (Lane Now or Today). Mark done, undo, skip, add.
- **Save:** quotes, principles, book lessons, tasks and brain dumps into their Notion lists. Also by right-click, Option+Shift+S, or `lu` + space in the address bar.
- **Focus:** a sprint timer that can block chosen sites until it ends.

## Install

1. Unzip `level-up-extension-<version>.zip` somewhere it can stay, such as `~/Developer/Level-Up-extension`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Press **Load unpacked** and choose the `level-up-extension-<version>` folder.
4. Follow the setup tab that opens. It needs the API token of the **Level Up App** connection: https://app.notion.com/developers/connections

Updating: load the new folder the same way. The extension ID is pinned, so the token and settings stay.

## Work on it

```
npm install
npm run build        # dist/
npm test             # logic checks
npm run test:chrome  # real Chromium against a stand-in Notion (pip install playwright; cert command is in tests/e2e.py)
npm run zip          # release/level-up-extension-<version>.zip
npm run demo         # demo-dist/demo.html, the clickable preview with made-up data
```

Bump the version in both `package.json` and `public/manifest.json`.

## How it works

| File | What it does |
|---|---|
| `src/lib/notion.ts` | All Notion calls. Column names must match Notion exactly, emoji included |
| `src/lib/store.ts` | Stored data, plus the outbox that keeps saves when Notion can't be reached |
| `src/lib/sprint.ts` | Sprint and site-blocking logic |
| `src/background.ts` | Right-click menu, shortcut, address bar, alarms, blocking |
| `src/panel/` | The panel and the page shown on a blocked site |

- It talks to Notion directly, not through the app's `/api` routes, so the app login doesn't affect it.
- The token is kept in this Chrome's extension storage and sent only to `api.notion.com`. Never commit it.
- Site access is asked for one site at a time, when that site is added to the block list.
