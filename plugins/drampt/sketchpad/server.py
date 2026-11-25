"""drampt sketchpad server.

Serves the drawing page (a fixed list of files beside this script) and saves
each sent sketch into the project folder
(./drampt-sketches/). Listens on 127.0.0.1 only and accepts sketches only
from its own page. Standard library only.

Talks to the drampt mod through stdout, one line each:
  READY <url>        the page is being served at <url>
  SAVED <json>       a sketch was saved: {"png", "svg", "note"}
"""
import base64
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
# The only files this server ever serves: URL path -> (file beside this script, type).
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.css": ("app.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/brushes.js": ("brushes.js", "text/javascript; charset=utf-8"),
    "/vendor/paper-core-0.12.18.min.js": ("vendor/paper-core-0.12.18.min.js", "text/javascript; charset=utf-8"),
    "/vendor/perfect-freehand-1.2.2.mjs": ("vendor/perfect-freehand-1.2.2.mjs", "text/javascript; charset=utf-8"),
}
OUT_DIR = "drampt-sketches"  # relative to the project (the working directory)
MAX_BYTES = 40 * 1024 * 1024  # a pasted render can be large
PREFERRED_PORT = 47717


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        entry = FILES.get(self.path)
        if not self.is_own_host() or entry is None:
            return self.send_error(404)
        name, kind = entry
        with open(os.path.join(HERE, name), "rb") as f:
            self.reply(200, kind, f.read())

    def do_POST(self):
        # Only our own page may send: same host, same origin, JSON body.
        # (A cross-site page cannot send JSON here without a preflight we never answer.)
        if (
            self.path != "/send"
            or not self.is_own_host()
            or self.headers.get("Origin") != self.origin()
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send_error(403)
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_BYTES:
            return self.send_error(413)
        try:
            data = json.loads(self.rfile.read(length))
            png = base64.b64decode(data["png"], validate=True)
            svg = str(data["svg"])
            note = " ".join(str(data.get("note", "")).split())[:300]
            if not png.startswith(b"\x89PNG") or not svg.startswith("<svg"):
                raise ValueError("not a sketch")
        except Exception:
            return self.send_error(400)

        os.makedirs(OUT_DIR, exist_ok=True)
        stem = os.path.join(OUT_DIR, time.strftime("sketch-%Y%m%d-%H%M%S"))
        n = 1
        while os.path.exists(stem + (f"-{n}" if n > 1 else "") + ".png"):
            n += 1
        stem += f"-{n}" if n > 1 else ""
        with open(stem + ".png", "wb") as f:
            f.write(png)
        with open(stem + ".svg", "w", encoding="utf-8") as f:
            f.write(svg)

        saved = {"png": stem + ".png", "svg": stem + ".svg", "note": note}
        print("SAVED " + json.dumps(saved), flush=True)
        self.reply(200, "application/json", json.dumps(saved).encode())

    def origin(self):
        return f"http://127.0.0.1:{self.server.server_port}"

    def is_own_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def reply(self, status, kind, body):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass  # keep stdout for the mod


def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PREFERRED_PORT), Handler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)  # any free port
    print(f"READY http://127.0.0.1:{server.server_port}/", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
