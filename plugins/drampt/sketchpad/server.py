"""drampt sketchpad server.

Serves the drawing page (a fixed list of files beside this script) and saves
each sent sketch into the project folder
(./drampt-sketches/). Listens on 127.0.0.1 only and accepts sketches only
from its own page. Standard library only.

Talks to the drampt mod through stdout, one line each:
  READY <url>        the page is being served at <url>
  SAVED <json>       a sketch was saved: {"png", "svg", "note"}, plus "glb" for a 3D model
                     and "video" for a recorded video (.mp4 or .webm)

POST /model saves one 3D file (Copy in 3D: GLB, OBJ, STL or USDZ) into the same folder and
answers with its full path, which the page puts on the clipboard. It isn't sent to Claude.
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
    "/studio3d.js": ("studio3d.js", "text/javascript; charset=utf-8"),
    "/shape3d.js": ("shape3d.js", "text/javascript; charset=utf-8"),
    "/editmode3d.js": ("editmode3d.js", "text/javascript; charset=utf-8"),
    "/relief3d.js": ("relief3d.js", "text/javascript; charset=utf-8"),
    "/sets3d.js": ("sets3d.js", "text/javascript; charset=utf-8"),
    "/camera3d.js": ("camera3d.js", "text/javascript; charset=utf-8"),
    "/draw3d.js": ("draw3d.js", "text/javascript; charset=utf-8"),
    "/highlight3d.js": ("highlight3d.js", "text/javascript; charset=utf-8"),
    "/mp4.js": ("mp4.js", "text/javascript; charset=utf-8"),
    "/layout.js": ("layout.js", "text/javascript; charset=utf-8"),
    "/pdf.js": ("pdf.js", "text/javascript; charset=utf-8"),
    "/fx.js": ("fx.js", "text/javascript; charset=utf-8"),
    "/fxpanel.js": ("fxpanel.js", "text/javascript; charset=utf-8"),
    "/wheel.js": ("wheel.js", "text/javascript; charset=utf-8"),
    "/extend.js": ("extend.js", "text/javascript; charset=utf-8"),
    "/turn.js": ("turn.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/exporters/OBJExporter.js": ("vendor/three-0.186.1/addons/exporters/OBJExporter.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/exporters/STLExporter.js": ("vendor/three-0.186.1/addons/exporters/STLExporter.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/exporters/USDZExporter.js": ("vendor/three-0.186.1/addons/exporters/USDZExporter.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/loaders/OBJLoader.js": ("vendor/three-0.186.1/addons/loaders/OBJLoader.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/loaders/STLLoader.js": ("vendor/three-0.186.1/addons/loaders/STLLoader.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/loaders/GLTFLoader.js": ("vendor/three-0.186.1/addons/loaders/GLTFLoader.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/utils/BufferGeometryUtils.js": ("vendor/three-0.186.1/addons/utils/BufferGeometryUtils.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/utils/SkeletonUtils.js": ("vendor/three-0.186.1/addons/utils/SkeletonUtils.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/libs/fflate.module.js": ("vendor/three-0.186.1/addons/libs/fflate.module.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/three.module.js": ("vendor/three-0.186.1/three.module.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/three.core.js": ("vendor/three-0.186.1/three.core.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/controls/OrbitControls.js": ("vendor/three-0.186.1/addons/controls/OrbitControls.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/controls/TransformControls.js": ("vendor/three-0.186.1/addons/controls/TransformControls.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/exporters/GLTFExporter.js": ("vendor/three-0.186.1/addons/exporters/GLTFExporter.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/environments/RoomEnvironment.js": ("vendor/three-0.186.1/addons/environments/RoomEnvironment.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/objects/Reflector.js": ("vendor/three-0.186.1/addons/objects/Reflector.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/EffectComposer.js": ("vendor/three-0.186.1/addons/postprocessing/EffectComposer.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/RenderPass.js": ("vendor/three-0.186.1/addons/postprocessing/RenderPass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/ShaderPass.js": ("vendor/three-0.186.1/addons/postprocessing/ShaderPass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/BokehPass.js": ("vendor/three-0.186.1/addons/postprocessing/BokehPass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/OutputPass.js": ("vendor/three-0.186.1/addons/postprocessing/OutputPass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/Pass.js": ("vendor/three-0.186.1/addons/postprocessing/Pass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/postprocessing/MaskPass.js": ("vendor/three-0.186.1/addons/postprocessing/MaskPass.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/shaders/BokehShader.js": ("vendor/three-0.186.1/addons/shaders/BokehShader.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/shaders/CopyShader.js": ("vendor/three-0.186.1/addons/shaders/CopyShader.js", "text/javascript; charset=utf-8"),
    "/vendor/three-0.186.1/addons/shaders/OutputShader.js": ("vendor/three-0.186.1/addons/shaders/OutputShader.js", "text/javascript; charset=utf-8"),
    "/vendor/paper-core-0.12.18.min.js": ("vendor/paper-core-0.12.18.min.js", "text/javascript; charset=utf-8"),
    "/vendor/perfect-freehand-1.2.2.mjs": ("vendor/perfect-freehand-1.2.2.mjs", "text/javascript; charset=utf-8"),
}
OUT_DIR = "drampt-sketches"  # relative to the project (the working directory)
MAX_BYTES = 100 * 1024 * 1024  # a pasted render, a 3D model or a video can be large
MAX_GLB = 30 * 1024 * 1024
MAX_VIDEO = 60 * 1024 * 1024
# A video must be what it says: MP4 has an "ftyp" box first, WebM the EBML signature.
VIDEO_CHECKS = {"mp4": lambda b: b[4:8] == b"ftyp", "webm": lambda b: b.startswith(b"\x1a\x45\xdf\xa3")}
# A 3D file copied from the page must be what it says.
MODEL_CHECKS = {
    "glb": lambda b: b.startswith(b"glTF"),
    "obj": lambda b: b.lstrip()[:1] in (b"#", b"v", b"o", b"g", b"m"),
    "stl": lambda b: len(b) >= 84,
    "usdz": lambda b: b.startswith(b"PK\x03\x04"),
}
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
            self.path not in ("/send", "/model")
            or not self.is_own_host()
            or self.headers.get("Origin") != self.origin()
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send_error(403)
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_BYTES:
            return self.send_error(413)
        if self.path == "/model":
            return self.save_model(length)
        try:
            data = json.loads(self.rfile.read(length))
            png = base64.b64decode(data["png"], validate=True)
            svg = str(data["svg"])
            note = " ".join(str(data.get("note", "")).split())[:300]
            if not png.startswith(b"\x89PNG") or not svg.startswith("<svg"):
                raise ValueError("not a sketch")
            glb = base64.b64decode(data["glb"], validate=True) if data.get("glb") else None
            if glb is not None and (not glb.startswith(b"glTF") or len(glb) > MAX_GLB):
                raise ValueError("not a glTF binary")
            video = base64.b64decode(data["video"], validate=True) if data.get("video") else None
            video_ext = data.get("videoExt")
            if video is not None and (video_ext not in VIDEO_CHECKS or not VIDEO_CHECKS[video_ext](video) or len(video) > MAX_VIDEO):
                raise ValueError("not a video")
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
        if glb is not None:
            with open(stem + ".glb", "wb") as f:
                f.write(glb)
            saved["glb"] = stem + ".glb"
        if video is not None:
            with open(stem + "." + video_ext, "wb") as f:
                f.write(video)
            saved["video"] = stem + "." + video_ext
        print("SAVED " + json.dumps(saved), flush=True)
        self.reply(200, "application/json", json.dumps(saved).encode())

    def save_model(self, length):
        try:
            data = json.loads(self.rfile.read(length))
            ext = data["ext"]
            body = base64.b64decode(data["data"], validate=True)
            if ext not in MODEL_CHECKS or not MODEL_CHECKS[ext](body) or len(body) > MAX_GLB:
                raise ValueError("not a 3D file")
        except Exception:
            return self.send_error(400)
        os.makedirs(OUT_DIR, exist_ok=True)
        stem = os.path.join(OUT_DIR, time.strftime("model-%Y%m%d-%H%M%S"))
        n = 1
        while os.path.exists(stem + (f"-{n}" if n > 1 else "") + "." + ext):
            n += 1
        path = stem + (f"-{n}" if n > 1 else "") + "." + ext
        with open(path, "wb") as f:
            f.write(body)
        self.reply(200, "application/json", json.dumps({"path": os.path.abspath(path)}).encode())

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
