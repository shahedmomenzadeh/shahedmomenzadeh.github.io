# Shahed Momenzadeh — Resume

Personal bilingual (English & Farsi) resume webpage hosted on GitHub Pages at https://shahedmomenzadeh.github.io/.

## Features
- **Bilingual Web Resume (`index.html`, `script.js`, `style.css`)**: Dynamically renders `data/resume.json` in English (LTR) and Farsi (RTL), including light/dark mode and custom sections.
- **Dual-Mode Admin Panel (`/admin/`)**: Add, edit, delete, and reorder entries in Profile (including extra links and optional phone-in-PDF), Skills, Projects, Experience, Education, and Custom Sections with a live A4 EN/FA PDF preview.
- **Automatic EN & FA PDF Builder (`scripts/build_pdfs.py` + GitHub Actions)**: Uses a single-source A4 template (`assets/pdf-template.js`) to generate `Shahed_Momenzadeh_Resume.pdf` and `Shahed_Momenzadeh_Resume_FA.pdf`.

## Using the Admin Panel

### 1. Live on GitHub Pages (`/admin/`)
1. Open `https://shahedmomenzadeh.github.io/admin/`.
2. Click **GitHub Settings** and paste a GitHub Fine-Grained Personal Access Token with **Contents: Read and write** permission on `shahedmomenzadeh/shahedmomenzadeh.github.io`. (Stored only in your browser's `localStorage`.)
3. Edit any fields and click **Publish to GitHub**.
4. GitHub Actions (`.github/workflows/build-pdfs.yml`) automatically rebuilds and commits both EN and FA PDFs whenever `data/resume.json` is pushed to `main`.

### 2. Local Dev Server (No Token Needed)
Run the stdlib Python server from `shahedmomenzadeh.github.io/`:
```bash
python scripts/admin_server.py --open
```
In local mode, the Admin Panel shows **Save to Disk** (writes `data/resume.json`) and **Build PDFs** (runs `scripts/build_pdfs.py` locally via Playwright or system Edge/Chrome).

### 3. Building PDFs from CLI
```bash
python scripts/build_pdfs.py
```
Optional flags: `--lang en|fa|all`, `--data path/to/resume.json`, `--out-dir path/to/dir`.
