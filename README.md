# DiffView

A fast, zero-dependency file and text diff viewer with side-by-side and unified comparison, word-level difference highlighting, syntax highlighting, drag-and-drop file loading, two-way hunk merging, and unified `.patch` export.

Designed to be **100% static and hostable on GitHub Pages** with no build steps, backend dependencies, or runtime package installations.

---

## Key Features

- **Side-by-Side & Unified Views**: Switch between split comparison and inline unified views. Viewports `<= 640px` default automatically to Unified view.
- **Linear-Space Myers Diff & Web Worker Offloading**: Computes line and token comparisons with Myers $O(ND)$ using $O(N+M)$ linear-space divide-and-conquer, automatically offloading large comparisons (`>= 1,500` combined lines or `>= 60,000` characters) to `src/js/diff-worker.js` with cancellation and synchronous fallback.
- **Syntax Highlighting**: Auto-detects or lets you select Plain text, JS / TS, JSON, Python, HTML / XML, CSS, and Markdown.
- **Client-Side Privacy**: Runs locally in the browser; files and text are never uploaded to a server.
- **Drag & Drop / File & Clipboard Controls**: Drop files onto either input panel, browse from disk, paste from clipboard, copy either side, swap inputs, or collapse input panels (`Hide inputs`).
- **Formatting & Filtering**: Pretty-print JSON, sort lines alphabetically, collapse unchanged context into expandable sections, show only differences (`Only diffs`), toggle line wrapping (`Wrap lines`), or ignore whitespace and letter case.
- **Hunk Merging & Navigation**: Apply individual change blocks in either direction (`->` / `<-`) in Side-by-Side view with `Undo merge`, jump between changes using `j` / `k` and `Alt+Down` / `Alt+Up`, or scrub via the keyboard-accessible minimap.
- **In-Diff Search**: Highlight matching text across comparison rows in real time with match counts.
- **Exports & Sharing**: Copy or download unified `.patch` files, export standalone HTML diff reports, or generate local `#share=` URL fragments (up to 16,000 encoded characters, with a privacy warning confirmation dialog before copying).
- **Offline Support & Themes**: Includes an optional service worker (`sw.js`) and Web App Manifest (`manifest.json`), plus a warm neutral light theme by default and an optional dark theme persisted in `localStorage`.
- **Keyboard Shortcuts**:
  - `j` / `k` or `Alt+Down` / `Alt+Up`: Next / Previous diff
  - `Alt+S`: Swap Original and Modified inputs
  - `Alt+V`: Switch between Side-by-Side and Unified views
  - `Esc`: Blur the active input, textarea, or select control (or close the Share dialog)

---

## Client-Side Sharing & Privacy Considerations

DiffView has no backend server, user accounts, or analytics. When you use **Share link**, the two filenames and text inputs are encoded into the URL fragment (`#share=...`).

- URL fragments are generally not sent to the origin web server as part of standard HTTP requests.
- **The link is not encrypted.** Anyone who receives or views the full URL can decode and read the compared text.
- Shared URLs may still be exposed through browser history, synced browsing data, copied messages, or screenshots.
- DiffView displays an explicit warning dialog before copying the link and validates/bounds decoded `#share=` payloads on load. Do not share sensitive or confidential content via share links.

---

## Project Structure

```
DiffView/
├── .github/workflows/ci.yml   # GitHub Actions CI (checks, unit tests, Playwright E2E)
├── .nojekyll                   # Disables Jekyll processing on GitHub Pages
├── LICENSE                    # MIT License (copyright holder placeholder pending confirmation)
├── index.html                 # Main application entry page
├── privacy.html               # Draft Privacy Policy page
├── terms.html                 # Draft Terms of Service page
├── manifest.json              # Web app manifest
├── sw.js                      # Offline static asset cache service worker
├── robots.txt                 # Search crawler directives
├── sitemap.xml                # Site URL map
├── package.json               # Dev tooling, static checks, unit & E2E scripts
├── scripts/
│   └── check.mjs              # JS syntax, license consistency & SW asset checks
├── src/
│   ├── styles/
│   │   ├── main.css           # Stylesheet entry point
│   │   ├── tokens.css         # Design tokens & light/dark theme variables
│   │   ├── base.css           # Base layout, buttons, header, footer, reduced motion
│   │   ├── workspace.css      # Inputs, dropzones, toolbar, search, stats bar
│   │   ├── diff.css           # Split/unified tables, minimap, syntax tokens, folds
│   │   └── overlays-docs.css  # Share dialog, toasts, legal docs & responsive rules
│   └── js/
│       ├── diff-engine.js     # Linear-space Myers O(ND) diff & unified patch engine
│       ├── diff-worker.js     # Web Worker wrapper for large comparisons
│       ├── syntax.js          # Lightweight client-side syntax highlighter
│       ├── sample-data.js     # Built-in sample presets (JS, JSON, Markdown)
│       ├── share-export.js    # Share-link validation/dialog, .patch & HTML exports
│       ├── diff-renderer.js   # Diff table, minimap & search highlight renderer
│       └── app.js             # UI controller, worker orchestration & shortcuts
└── tests/
    ├── diff-engine.test.js    # Node.js unit & property-based tests for diff-engine.js
    ├── share-export.test.js   # Node.js unit tests for share-link encoding/validation
    ├── syntax.test.js         # Node.js unit tests for syntax.js
    ├── e2e.mjs                # Playwright desktop, tablet & mobile E2E test suite
    └── test-runner.html       # Browser unit test runner for diff-engine.js
```

---

## Running Locally & Testing

You can open `index.html` directly in a browser or serve the root directory with any static file server (recommended for Web Worker and Service Worker support):

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

### Automated Tests & Checks

Running the automated test suite requires **Node.js `>= 20`** and installing dev dependencies once:

```bash
npm install
npx playwright install chromium
```

Available commands:

- **Static checks** (JS syntax, license metadata consistency, service worker asset paths):
  ```bash
  npm run check
  ```
- **Unit tests** (Node.js built-in test runner against production JS modules):
  ```bash
  npm test
  ```
- **Playwright E2E suite** (desktop `1440px`, tablet `768px`, mobile `390px`, worker fallback, sharing, exports):
  ```bash
  npm run test:e2e
  ```
- **Run everything**:
  ```bash
  npm run test:all
  ```
- **Browser unit tests**: open `tests/test-runner.html` via a local static server.

---

## Hosting on GitHub Pages

1. Push the repository to GitHub.
2. Open **Settings** -> **Pages** in your repository.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, and save.

---

## Contributing

1. Fork or clone the repository and install dev dependencies (`npm install`).
2. Keep the application zero-dependency at runtime and preserve static/offline compatibility.
3. Run `npm run test:all` before opening a pull request.

---

## License

Licensed under the **MIT License** (see [`LICENSE`](./LICENSE) and [`package.json`](./package.json)).

> **Note:** The root `LICENSE` file currently uses `Copyright (c) 2026 [COPYRIGHT HOLDER]` as a placeholder pending confirmation by the repository owner prior to formal release.

Built by **bitwisebro** ([Portfolio & Contact](https://bitwisebro.github.io/)).
