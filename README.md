# DiffView

A fast, zero-dependency file and text diff viewer with side-by-side and unified comparison, word-level difference highlighting, syntax highlighting, drag-and-drop file loading, two-way hunk merging, and unified `.patch` export.

Designed to be **100% static and hostable on GitHub Pages** with no build steps, backend dependencies, or runtime package installations.

---

## Key Features

- **Side-by-Side & Unified Views**: Switch between split comparison and inline unified views. Viewports `<= 640px` default automatically to Unified view.
- **Word-Level Diffing**: Highlights exact tokens and punctuation changed inside modified lines using Myers $O(ND)$ line and token comparison.
- **Syntax Highlighting**: Auto-detects or lets you select Plain text, JS / TS, JSON, Python, HTML / XML, CSS, and Markdown.
- **Client-Side Privacy**: Runs locally in the browser; files and text are never uploaded to a server.
- **Drag & Drop / File & Clipboard Controls**: Drop files onto either input panel, browse from disk, paste from clipboard, copy either side, swap inputs, or collapse input panels (`Hide inputs`).
- **Formatting & Filtering**: Pretty-print JSON, sort lines alphabetically, collapse unchanged context into expandable sections, show only differences (`Only diffs`), toggle line wrapping (`Wrap lines`), or ignore whitespace and letter case.
- **Hunk Merging & Navigation**: Apply individual change blocks in either direction (`->` / `<-`) in Side-by-Side view with `Undo merge`, or jump between changes using `j` / `k` and `Alt+Down` / `Alt+Up`.
- **In-Diff Search & Minimap**: Highlight matching text across comparison rows in real time and jump to sections via the overview minimap.
- **Exports & Sharing**: Copy or download unified `.patch` files, export standalone HTML diff reports, or generate local `#share=` URL fragments (up to 16,000 encoded characters, falling back to `.patch` export for larger diffs).
- **Offline Support & Themes**: Includes an optional service worker (`sw.js`) and Web App Manifest (`manifest.json`), plus a warm neutral light theme by default and an optional dark theme persisted in `localStorage`.
- **Keyboard Shortcuts**:
  - `j` / `k` or `Alt+Down` / `Alt+Up`: Next / Previous diff
  - `Alt+S`: Swap Original and Modified inputs
  - `Alt+V`: Switch between Side-by-Side and Unified views
  - `Esc`: Blur the active input, textarea, or select control

---

## Project Structure

```
DiffView/
├── .nojekyll                # Disables Jekyll processing on GitHub Pages
├── index.html               # Main application entry page
├── privacy.html             # Draft Privacy Policy page
├── terms.html               # Draft Terms of Service page
├── manifest.json            # Web app manifest
├── sw.js                    # Offline static asset cache service worker
├── robots.txt               # Search crawler directives
├── sitemap.xml              # Site URL map
├── package.json             # Dev tooling & Playwright test script
├── README.md                # Documentation & deployment guide
├── src/
│   ├── styles/
│   │   └── main.css         # Design tokens, layout, light/dark themes
│   └── js/
│       ├── diff-engine.js   # Core Myers O(ND) + word-level diff engine
│       ├── syntax.js        # Lightweight client-side syntax highlighter
│       ├── sample-data.js   # Built-in sample presets (JS, JSON, Markdown)
│       └── app.js           # UI controller, event bindings & exports
└── tests/
    ├── e2e.mjs              # Playwright desktop & mobile E2E test suite
    ├── test-runner.html     # Browser unit test runner for diff-engine.js
    └── test_diff_engine.py  # Python verification suite for Myers diff logic
```

---

## Running Locally & Testing

You can open `index.html` directly in a browser or serve the root directory with any static file server:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

### Automated Tests

Running the Playwright suite requires installing dev dependencies once (`npm install`), while the web app itself requires no installation:

- **Playwright E2E suite**: `npm test` (or `node tests/e2e.mjs`)
- **Python algorithm checks**: `python tests/test_diff_engine.py`
- **Browser unit tests**: open `tests/test-runner.html` via a local static server

---

## Hosting on GitHub Pages

1. Push the repository to GitHub.
2. Open **Settings** -> **Pages** in your repository.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, and save.

---

## License & Author

MIT License (matching `package.json`).

Built by **bitwisebro** ([Portfolio & Contact](https://bitwisebro.github.io/)).
