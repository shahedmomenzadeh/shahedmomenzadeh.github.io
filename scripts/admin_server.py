#!/usr/bin/env python3
"""Local stdlib dev server for the Resume Admin Panel and automatic PDF builder."""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import os
import subprocess
import sys
import webbrowser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = REPO_ROOT / "data" / "resume.json"
BUILD_SCRIPT = REPO_ROOT / "scripts" / "build_pdfs.py"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pdfs import detect_pdf_engine  # noqa: E402


REQUIRED_KEYS = ("profile", "skills", "projects", "experience", "education")


class AdminRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Serves static site files plus /api/* endpoints for local resume editing."""

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self._send_json(200, {"ok": True, "mode": "local", "pdfEngine": detect_pdf_engine()})
            return
        if path == "/api/resume":
            try:
                data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
                self._send_json(200, data)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/api/resume":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length)
                data = json.loads(raw.decode("utf-8"))
                if not isinstance(data, dict) or not all(k in data for k in REQUIRED_KEYS):
                    self._send_json(400, {"ok": False, "error": "Missing required resume top-level keys."})
                    return
                formatted = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
                tmp_path = DATA_PATH.with_suffix(".json.tmp")
                tmp_path.write_text(formatted, encoding="utf-8")
                os.replace(tmp_path, DATA_PATH)
                self._send_json(200, {"ok": True})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/build-pdfs":
            try:
                proc = subprocess.run(
                    [sys.executable, str(BUILD_SCRIPT)],
                    cwd=str(REPO_ROOT),
                    capture_output=True,
                    text=True,
                    timeout=120,
                )
                ok = proc.returncode == 0
                self._send_json(
                    200 if ok else 500,
                    {"ok": ok, "stdout": proc.stdout, "stderr": proc.stderr},
                )
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"ok": False, "error": "Not found"})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run local Resume Admin server.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--open", action="store_true", help="Open /admin/ in your default browser")
    args = parser.parse_args(argv)

    handler = functools.partial(AdminRequestHandler, directory=str(REPO_ROOT))
    server = http.server.ThreadingHTTPServer((args.host, args.port), handler)
    admin_url = f"http://{args.host}:{args.port}/admin/"
    print(f"Serving resume & admin panel at {admin_url}")
    print(f"Detected PDF engine: {detect_pdf_engine()}")
    print("Press Ctrl+C to stop.")

    if args.open:
        webbrowser.open(admin_url)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
