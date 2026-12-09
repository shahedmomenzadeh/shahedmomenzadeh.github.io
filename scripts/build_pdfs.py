#!/usr/bin/env python3
"""Build English and Farsi A4 resume PDFs from data/resume.json using assets/pdf-template.js."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_PATH = REPO_ROOT / "data" / "resume.json"
TEMPLATE_JS_PATH = REPO_ROOT / "assets" / "pdf-template.js"

OUTPUT_FILENAMES = {
    "en": "Shahed_Momenzadeh_Resume.pdf",
    "fa": "Shahed_Momenzadeh_Resume_FA.pdf",
}


def find_chromium_binary() -> tuple[str, str] | None:
    """Locate a local Chromium-based browser binary for --headless --print-to-pdf fallback."""
    candidates: list[tuple[str, str]] = [
        ("chrome", "google-chrome"),
        ("chromium", "chromium"),
        ("chromium", "chromium-browser"),
        ("edge", "msedge"),
    ]
    for engine, cmd in candidates:
        found = shutil.which(cmd)
        if found:
            return engine, found

    if os.name == "nt":
        win_paths = [
            ("edge", Path(os.environ.get("ProgramFiles(x86)", "")) / "Microsoft/Edge/Application/msedge.exe"),
            ("edge", Path(os.environ.get("ProgramFiles", "")) / "Microsoft/Edge/Application/msedge.exe"),
            ("chrome", Path(os.environ.get("ProgramFiles", "")) / "Google/Chrome/Application/chrome.exe"),
            ("chrome", Path(os.environ.get("ProgramFiles(x86)", "")) / "Google/Chrome/Application/chrome.exe"),
            ("chrome", Path(os.environ.get("LocalAppData", "")) / "Google/Chrome/Application/chrome.exe"),
        ]
        for engine, path in win_paths:
            if path.is_file():
                return engine, str(path)

    return None


def detect_pdf_engine() -> str:
    """Return the available PDF engine name ('playwright', 'edge', 'chrome', 'chromium', or 'none')."""
    try:
        import playwright.sync_api  # noqa: F401

        return "playwright"
    except ImportError:
        pass

    browser = find_chromium_binary()
    return browser[0] if browser else "none"


def build_with_playwright(data: dict, template_js: str, langs: list[str], out_dir: Path) -> None:
    """Render EN/FA PDFs via Playwright headless Chromium."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page()
            for lang in langs:
                page.set_content("<!DOCTYPE html><html><head></head><body></body></html>")
                page.add_script_tag(content=template_js)
                html = page.evaluate(
                    "([data, lang]) => window.ResumePdfTemplate.renderResumePdfHtml(data, lang)",
                    [data, lang],
                )
                page.set_content(html, wait_until="networkidle")
                page.evaluate("() => document.fonts.ready")
                out_path = out_dir / OUTPUT_FILENAMES[lang]
                page.pdf(
                    path=str(out_path),
                    format="A4",
                    print_background=True,
                    prefer_css_page_size=True,
                )
                size_kb = out_path.stat().st_size / 1024
                print(f"[playwright] Built {out_path.name} ({size_kb:.1f} KB)")
        finally:
            browser.close()


def build_with_chromium_cli(
    browser_bin: str,
    engine_name: str,
    data: dict,
    template_js: str,
    langs: list[str],
    out_dir: Path,
) -> None:
    """Render EN/FA PDFs via system Chromium/Edge --headless --print-to-pdf."""
    # Escape </script> inside embedded JSON/JS just in case
    safe_data_json = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    safe_template_js = template_js.replace("</script>", "<\\/script>")

    with tempfile.TemporaryDirectory(prefix="resume_pdf_") as tmpdir:
        tmp_path = Path(tmpdir)
        for lang in langs:
            wrapper_html = f"""<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /></head>
<body>
<script>
{safe_template_js}
const RESUME_DATA = {safe_data_json};
const TARGET_LANG = {json.dumps(lang)};
const renderedHtml = window.ResumePdfTemplate.renderResumePdfHtml(RESUME_DATA, TARGET_LANG);
document.open();
document.write(renderedHtml);
document.close();
</script>
</body>
</html>
"""
            html_file = tmp_path / f"resume_{lang}.html"
            html_file.write_text(wrapper_html, encoding="utf-8")

            out_path = (out_dir / OUTPUT_FILENAMES[lang]).resolve()
            user_data_dir = tmp_path / f"profile_{lang}"
            cmd = [
                browser_bin,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                f"--user-data-dir={user_data_dir}",
                "--no-pdf-header-footer",
                "--virtual-time-budget=6000",
                f"--print-to-pdf={out_path}",
                html_file.as_uri(),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if proc.returncode != 0 or not out_path.is_file() or out_path.stat().st_size == 0:
                raise RuntimeError(
                    f"{engine_name} failed for {lang} (exit {proc.returncode}): {proc.stderr or proc.stdout}"
                )
            size_kb = out_path.stat().st_size / 1024
            print(f"[{engine_name}] Built {out_path.name} ({size_kb:.1f} KB)")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build EN and FA resume PDFs from resume.json.")
    parser.add_argument("--lang", choices=["all", "en", "fa"], default="all", help="Which language PDF to build.")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH, help="Path to resume.json.")
    parser.add_argument("--out-dir", type=Path, default=REPO_ROOT, help="Output directory for generated PDFs.")
    args = parser.parse_args(argv)

    if not args.data.is_file():
        print(f"Error: data file not found: {args.data}", file=sys.stderr)
        return 1
    if not TEMPLATE_JS_PATH.is_file():
        print(f"Error: template JS not found: {TEMPLATE_JS_PATH}", file=sys.stderr)
        return 1

    data = json.loads(args.data.read_text(encoding="utf-8"))
    template_js = TEMPLATE_JS_PATH.read_text(encoding="utf-8")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    langs = ["en", "fa"] if args.lang == "all" else [args.lang]

    try:
        import playwright.sync_api  # noqa: F401

        has_playwright = True
    except ImportError:
        has_playwright = False

    if has_playwright:
        build_with_playwright(data, template_js, langs, args.out_dir)
        return 0

    browser = find_chromium_binary()
    if browser:
        engine_name, browser_bin = browser
        build_with_chromium_cli(browser_bin, engine_name, data, template_js, langs, args.out_dir)
        return 0

    print(
        "Error: No PDF engine found. Install Playwright (`pip install -r scripts/requirements.txt && playwright install chromium`) "
        "or install Edge/Chrome.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
