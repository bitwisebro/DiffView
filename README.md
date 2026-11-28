# DiffView

A fast, modern, zero-dependency file and text diff viewer with side-by-side (split) and unified comparison, word/character-level difference highlighting, drag-and-drop file loading, and instant unified `.patch` export.

Designed specifically to be **100% static and hostable on GitHub Pages** with no build steps, backend dependencies, or package installations needed.

---

## 🌟 Key Features

- **Split & Unified Views**: Toggle seamlessly between side-by-side and unified inline diff modes.
- **Intra-Line Word & Character Diffing**: Modified lines visually highlight the exact tokens or characters that changed.
- **Zero-Dependency & 100% Private**: Runs entirely in the client's browser. Files are never uploaded to any server.
- **Drag & Drop / File Upload**: Drag files directly onto the input zones or browse from disk.
- **Context Folding**: Option to collapse long unchanged sections to focus strictly on modifications.
- **Ignore Options**: Toggle "Ignore Whitespace" and "Ignore Case" on the fly.
- **Change Navigation**: Jump to the next (`j` / `Alt+Down`) or previous (`k` / `Alt+Up`) change hunk with smooth auto-scroll.
- **In-Diff Search**: Instant real-time text filter and keyword highlighting across comparison rows.
- **Export Capabilities**:
  - Copy unified git-compatible patch to clipboard.
  - Download `.patch` file.
  - Download self-contained HTML diff report.
- **Dark & Light Themes**: Clean theme toggle with automatic persistence in `localStorage`.
- **Keyboard Shortcuts**:
  - `j` / `k` or `Alt+Down` / `Alt+Up`: Next / Previous diff
  - `Alt+S`: Swap File A and File B
  - `Alt+V`: Switch between Side-by-Side and Unified views

---

## 🚀 How to Host on GitHub Pages

Because **DiffView** is completely static (HTML5, CSS3, ES6 JavaScript), deploying to GitHub Pages takes under 1 minute:

### Option 1: Direct Repository Root (Recommended)
1. Push this repository to GitHub:
   ```bash
   git init
   git add .
   git commit -m "Initial commit of DiffView"
   git remote add origin https://github.com/<your-username>/<your-repo-name>.git
   git branch -M main
   git push -u origin main
   ```
2. In your GitHub repository, navigate to **Settings** → **Pages** (in the left sidebar).
3. Under **Build and deployment**:
   - **Source**: Select `Deploy from a branch`.
   - **Branch**: Select `main` (or `master`) and folder `/(root)`.
   - Click **Save**.
4. In about 30 seconds, your app will be live at:
   ```
   https://<your-username>.github.io/<your-repo-name>/
   ```

*(Note: The included `.nojekyll` file ensures GitHub Pages bypasses Jekyll static site generator transformations, serving files with optimal speed and zero configuration).*

---

## 💻 Running Locally

You don't need any server to run DiffView locally:
- Simply double-click `index.html` to open it in your browser (`file:///` protocol works out of the box).
- Or run a lightweight local static server using Python:
  ```bash
  python -m http.server 8000
  ```
  Then open `http://localhost:8000` in your browser.

---

## 📁 Project Structure

```
DiffView/
├── .nojekyll          # Disables Jekyll processing on GitHub Pages
├── index.html         # Main HTML interface & layout
├── style.css          # Modern responsive CSS (Dark & Light theme tokens)
├── diff.js            # Core diff algorithm (Myers O(ND) + Word-level LCS)
├── sample-data.js     # Built-in demo presets (JS, JSON, Markdown)
├── app.js             # UI controller, event bindings & export logic
├── README.md          # Documentation & deployment guide
└── test_diff_engine.py# Automated regression test suite
```

---

## 📜 License & Author

MIT License. Free to use, modify, and host anywhere.

Built by **bitwisebro** — [Portfolio & Contact](https://bitwisebro.github.io/)
