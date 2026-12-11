"""Builds the one-file test page from the plugin's editor files."""
import os, re, subprocess, sys, tempfile
src, out = sys.argv[1], sys.argv[2]
read = lambda name: open(f"{src}/{name}", encoding="utf-8").read()
css, app, paper, pf = read("app.css"), read("app.js"), read("vendor/paper-core-0.12.18.min.js"), read("vendor/perfect-freehand-1.2.2.mjs")

# perfect-freehand: keep the module's code, turn its export list into local names.
exports = re.search(r"export\{([^}]*)\};?\s*$", pf)
pf_code = pf[: exports.start()]
names = dict(reversed(part.strip().split(" as ")) for part in exports.group(1).split(","))
pf_code = f"const getStroke = (() => {{\n{pf_code}\nreturn {names['getStroke']};\n}})();\n"
# brushes.js: its own scope (it also declares `paper`), handing back what app.js imports.
brushes = read("brushes.js")
imported = re.search(r"^import \{([^}]*)\} from './brushes.js'\n", app, flags=re.M)
names = [n.strip() for n in imported.group(1).split(",")]
app = app.replace(imported.group(0), "")
brushes = re.sub(r"^import \{ getStroke \} from '[^']+'\n", "", brushes, flags=re.M)
brushes = re.sub(r"^export (const|function) ", r"\1 ", brushes, flags=re.M)
pf_code += f"const {{ {', '.join(names)} }} = (() => {{\n{brushes}\nreturn {{ {', '.join(names)} }};\n}})();\n"
# pdf.js the same way.
pdf_import = re.search(r"^import \{([^}]*)\} from './pdf.js'\n", app, flags=re.M)
pdf_names = [n.strip() for n in pdf_import.group(1).split(",")]
app = app.replace(pdf_import.group(0), "")
pdf = re.sub(r"^export (const|function|async function) ", r"\1 ", read("pdf.js"), flags=re.M)
pf_code += f"const {{ {', '.join(pdf_names)} }} = (() => {{\n{pdf}\nreturn {{ {', '.join(pdf_names)} }};\n}})();\n"
# layout.js (Lite or Full) the same way.
lay_import = re.search(r"^import \{([^}]*)\} from './layout.js'\n", app, flags=re.M)
lay_names = [n.strip() for n in lay_import.group(1).split(",")]
app = app.replace(lay_import.group(0), "")
lay = re.sub(r"^export (const|function|async function) ", r"\1 ", read("layout.js"), flags=re.M)
pf_code += f"const {{ {', '.join(lay_names)} }} = (() => {{\n{lay}\nreturn {{ {', '.join(lay_names)} }};\n}})();\n"
# mp4.js (the video writer) the same way.
mp4_import = re.search(r"^import \{([^}]*)\} from './mp4.js'\n", app, flags=re.M)
mp4_names = [n.strip() for n in mp4_import.group(1).split(",")]
app = app.replace(mp4_import.group(0), "")
mp4 = re.sub(r"^export (const|function|async function) ", r"\1 ", read("mp4.js"), flags=re.M)
pf_code += f"const {{ {', '.join(mp4_names)} }} = (() => {{\n{mp4}\nreturn {{ {', '.join(mp4_names)} }};\n}})();\n"
# fx.js (effects), imported whole as `fx`: every export, in one object.
fx_import = re.search(r"^import \* as fx from './fx.js'\n", app, flags=re.M)
app = app.replace(fx_import.group(0), "")
fx_code = read("fx.js")
fx_names = re.findall(r"^export (?:const|function|async function|let) (\w+)", fx_code, flags=re.M)
fx_code = re.sub(r"^export (const|function|async function|let) ", r"\1 ", fx_code, flags=re.M)
pf_code += f"const fx = (() => {{\n{fx_code}\nreturn {{ {', '.join(fx_names)} }};\n}})();\n"
# fxpanel.js the same way as layout.js; its own `import * as fx` is the `fx` above.
fxp_import = re.search(r"^import \{([^}]*)\} from './fxpanel.js'\n", app, flags=re.M)
fxp_names = [n.strip() for n in fxp_import.group(1).split(",")]
app = app.replace(fxp_import.group(0), "")
fxp = re.sub(r"^import \* as fx from './fx.js'\n", "", read("fxpanel.js"), flags=re.M)
fxp = re.sub(r"^export (const|function|async function) ", r"\1 ", fxp, flags=re.M)
pf_code += f"const {{ {', '.join(fxp_names)} }} = (() => {{\n{fxp}\nreturn {{ {', '.join(fxp_names)} }};\n}})();\n"
# wheel.js (the brush wheel) the same way.
wh_import = re.search(r"^import \{([^}]*)\} from './wheel.js'\n", app, flags=re.M)
wh_names = [n.strip() for n in wh_import.group(1).split(",")]
app = app.replace(wh_import.group(0), "")
wh = re.sub(r"^export (const|function|async function) ", r"\1 ", read("wheel.js"), flags=re.M)
pf_code += f"const {{ {', '.join(wh_names)} }} = (() => {{\n{wh}\nreturn {{ {', '.join(wh_names)} }};\n}})();\n"
# extend.js (the Alt+Q panels) the same way.
ex_import = re.search(r"^import \{([^}]*)\} from './extend.js'\n", app, flags=re.M)
ex_names = [n.strip() for n in ex_import.group(1).split(",")]
app = app.replace(ex_import.group(0), "")
ex = re.sub(r"^export (const|function|async function) ", r"\1 ", read("extend.js"), flags=re.M)
pf_code += f"const {{ {', '.join(ex_names)} }} = (() => {{\n{ex}\nreturn {{ {', '.join(ex_names)} }};\n}})();\n"
# turn.js (The Turn) the same way.
tu_import = re.search(r"^import \{([^}]*)\} from './turn.js'\n", app, flags=re.M)
tu_names = [n.strip() for n in tu_import.group(1).split(",")]
app = app.replace(tu_import.group(0), "")
tu = re.sub(r"^export (const|function|async function) ", r"\1 ", read("turn.js"), flags=re.M)
pf_code += f"const {{ {', '.join(tu_names)} }} = (() => {{\n{tu}\nreturn {{ {', '.join(tu_names)} }};\n}})();\n"
assert not re.search(r"^import ", app, flags=re.M), "app.js still imports something"

body = read("index.html").split("<body", 1)[1].split(">", 1)[1].split("<script", 1)[0]
body = body.replace('<span class="mark">DRAMPT</span>', '<span class="mark">DRAMPT</span><span class="badge">Test page</span>')
body = body.replace('title="Save PNG + SVG to the project and send to Claude">Send</button>',
  'title="Send the sheet to Claude for a read (Enter in the note)">Send to Claude</button>\n'
  '    <button id="savePng" class="text" hidden>Save PNG</button>\n    <button id="saveSvg" class="text" hidden>Save SVG</button>')
body = body.replace('<canvas id="stage" resize></canvas>',
  '<canvas id="stage" resize></canvas>\n    <section id="reply" hidden aria-live="polite"><header><h2>Claude\'s read</h2>'
  '<button id="closeReply" class="text" aria-label="Close">Close</button></header><p id="replyText"></p></section>')

extra_css = """
.badge { font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); border: 1px solid var(--line); border-radius: 3px; padding: 2px 6px; margin-right: 6px; }
#reply { position: absolute; left: 12px; right: 12px; bottom: 12px; max-height: 45%; overflow: auto; background: var(--panel);
  border: 1px solid var(--line); border-radius: 6px; padding: 10px 14px 14px; box-shadow: 0 10px 30px rgba(0,0,0,.5); -webkit-user-select: text; user-select: text; }
#reply[hidden] { display: none; }
#reply header { display: flex; align-items: center; justify-content: space-between; }
#reply h2 { margin: 0; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--dim); }
#replyText { margin: 8px 0 0; max-width: 70ch; white-space: pre-wrap; font-size: 13px; line-height: 1.55; }
"""

send_js = r"""
// Test page: Send asks Claude about the sheet; Save offers the files.
(() => {
  let sample = null, downloads = null
  const reply = () => document.getElementById('reply'), text = () => document.getElementById('replyText')
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-')
  window.dramptSave = async (name, blob) => {
    if (!downloads) { window.drampt?.say('Saving files isn\'t available in this view.'); return }
    // The test page may only save some file types: OBJ is text, so it goes as .obj.txt;
    // GLB, STL and USDZ need the plugin.
    if (/\.(glb|stl|usdz)$/.test(name)) { window.drampt?.say('GLB, STL and USDZ files save from the drampt plugin. Here you can save PNG, SVG, PDF, JPEG and OBJ (as .obj.txt).'); return }
    try { await downloads.save({ filename: name.replace(/\.obj$/, '.obj.txt'), data: blob }) }
    catch (_) { window.drampt?.say(`This page can't save a .${name.split('.').pop()} file. The drampt plugin saves videos and models straight into your project.`) }
  }
  window.dramptSend = async ({ toPngBlob, note, say }) => {
    if (!sample) { say("Claude isn't reachable from this view. Use Copy or Save."); return }
    reply().hidden = false; text().textContent = 'Thinking…'
    const prompt = 'A fashion designer sent you this sheet from their drawing studio as visual reference: ' +
      'brush and pen lines, possibly over a pasted render or photo.' +
      (note ? `\nTheir note: "${note}"` : '\nThey added no note.') +
      '\n\nIn plain prose, no headings: say what you see (silhouette, proportions, details you can make out), ' +
      'then give two or three short, concrete design observations or questions that would help develop it. Under 150 words.'
    try {
      const png = await toPngBlob()
      await sample(prompt, { images: [png], cache: false, onText: ({ text: t }) => { text().textContent = t } })
      say('Sent to Claude.')
    } catch (e) {
      const copy = { not_granted: 'You declined sending to Claude, so nothing was sent. Reload the page to be asked again.',
        rate_limited: 'Too many sends at once. Wait a moment, then press Send again.', images_unavailable: "This view can't send images to Claude." }
      text().textContent = (e && e.text) || copy[e && e.code] || "The sheet didn't reach Claude. Press Send to try again."
      say('Not sent.')
    }
  }
  async function save(kind) {
    if (!downloads || !window.drampt.hasContent()) return
    try {
      const data = kind === 'png' ? await window.drampt.toPngBlob() : new Blob([window.drampt.toSvg()], { type: 'image/svg+xml' })
      await downloads.save({ filename: `sketch-${stamp()}.${kind}`, data })
      window.drampt.say('Saved.')
    } catch (e) { window.drampt.say(e && e.code === 'declined' ? '' : 'Not saved.') }
  }
  document.addEventListener('DOMContentLoaded', () => {})
  const wire = () => {
    document.getElementById('savePng').addEventListener('click', () => save('png'))
    document.getElementById('saveSvg').addEventListener('click', () => save('svg'))
    document.getElementById('closeReply').addEventListener('click', () => { reply().hidden = true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire()
  ;(async () => {
    if (!window.claude) return
    try { sample = await claude.use('sample') } catch (_) {}
    try { downloads = await claude.use('downloads') } catch (_) {}
    document.getElementById('savePng').hidden = !downloads
    document.getElementById('saveSvg').hidden = !downloads
  })()
})()
"""

# The 3D studio and three.js, joined into one classic script that sets
# window.drampt3dModule (app.js uses it instead of loading studio3d.js). A small
# linker turns each ES module into a function scope; it knows only the import and
# export forms these files use, and fails loudly on anything else.
SPEC = r"([^}]*)"
def link(name, code, specifiers):
    out, entries = code, []
    def target(spec):
        if spec not in specifiers: raise SystemExit(f"{name}: unknown import {spec!r}")
        return f"__m[{specifiers[spec]!r}]"
    def pairs(body):
        return [tuple(part.split(" as ")) if " as " in part else (part, part)
                for part in (p.strip() for p in body.replace("\n", " ").split(",")) if part]
    def reexport(m):
        entries.extend(f"{b}: {target(m.group(2))}.{a}" for a, b in pairs(m.group(1))); return ""
    out = re.sub(r"^export\s*\{" + SPEC + r"\}\s*from\s*'([^']+)';?", reexport, out, flags=re.M)
    out = re.sub(r"^import\s*\{" + SPEC + r"\}\s*from\s*'([^']+)';?",
                 lambda m: "const { " + ", ".join(f"{a}: {b}" for a, b in pairs(m.group(1))) + f" }} = {target(m.group(2))};", out, flags=re.M)
    out = re.sub(r"^import\s*\*\s*as\s*(\w+)\s*from\s*'([^']+)';?", lambda m: f"const {m.group(1)} = {target(m.group(2))};", out, flags=re.M)
    def local(m):
        entries.extend(f"{b}: {a}" for a, b in pairs(m.group(1))); return ""
    out = re.sub(r"^export\s*\{" + SPEC + r"\};?", local, out, flags=re.M)
    def decl(m):
        entries.append(f"{m.group(2)}: {m.group(2)}"); return f"{m.group(1)} {m.group(2)}"
    out = re.sub(r"^export\s+(async\s+function|function|class|const|let|var)\s+(\w+)", decl, out, flags=re.M)
    left = re.search(r"^\s*(import|export)\b[^(]", out, flags=re.M)
    if left: raise SystemExit(f"{name}: cannot link {out[left.start():left.start() + 80]!r}")
    return f"__m[{name!r}] = (() => {{ 'use strict';\n{out}\nreturn {{ {', '.join(entries)} }};\n}})();\n"

three = f"{src}/vendor/three-0.186.1"
# In dependency order: helpers first, then the add-ons that import them.
addons = ["libs/fflate.module.js", "utils/BufferGeometryUtils.js", "utils/SkeletonUtils.js",
          "controls/OrbitControls.js", "controls/TransformControls.js", "exporters/GLTFExporter.js", "environments/RoomEnvironment.js",
          "exporters/OBJExporter.js", "exporters/STLExporter.js", "exporters/USDZExporter.js",
          "loaders/OBJLoader.js", "loaders/STLLoader.js", "loaders/GLTFLoader.js", "objects/Reflector.js",
          "postprocessing/Pass.js", "shaders/CopyShader.js", "postprocessing/ShaderPass.js", "postprocessing/MaskPass.js",
          "postprocessing/EffectComposer.js", "postprocessing/RenderPass.js", "shaders/BokehShader.js", "postprocessing/BokehPass.js",
          "shaders/OutputShader.js", "postprocessing/OutputPass.js"]
to_three = {"three": "three", "../libs/fflate.module.js": "libs/fflate.module.js",
            "../utils/BufferGeometryUtils.js": "utils/BufferGeometryUtils.js", "../utils/SkeletonUtils.js": "utils/SkeletonUtils.js",
            "../shaders/CopyShader.js": "shaders/CopyShader.js", "../shaders/BokehShader.js": "shaders/BokehShader.js",
            "../shaders/OutputShader.js": "shaders/OutputShader.js", "./Pass.js": "postprocessing/Pass.js",
            "./ShaderPass.js": "postprocessing/ShaderPass.js", "./MaskPass.js": "postprocessing/MaskPass.js"}
parts = [link("core", read("vendor/three-0.186.1/three.core.js"), {}),
         link("three", read("vendor/three-0.186.1/three.module.js"), {"./three.core.js": "core"})]
for a in addons:
    parts.append(link(a, read(f"vendor/three-0.186.1/addons/{a}"), to_three))
local = {"./shape3d.js": "shape3d", "./editmode3d.js": "editmode3d", "./relief3d.js": "relief3d",
         "./sets3d.js": "sets3d", "./camera3d.js": "camera3d", "./mp4.js": "mp4", "./draw3d.js": "draw3d", "./highlight3d.js": "highlight3d"}
to_addons = {f"three/addons/{a}": a for a in addons}
to_fflate = {**to_three, "three/addons/libs/fflate.module.js": "libs/fflate.module.js"}
parts.append(link("shape3d", read("shape3d.js"), to_three))
parts.append(link("relief3d", read("relief3d.js"), to_fflate))
parts.append(link("editmode3d", read("editmode3d.js"), {**to_fflate, **local}))
parts.append(link("mp4", read("mp4.js"), {}))
parts.append(link("sets3d", read("sets3d.js"), {**to_three, **to_addons}))
parts.append(link("camera3d", read("camera3d.js"), {**to_three, **to_addons, **local}))
parts.append(link("draw3d", read("draw3d.js"), {**to_three, **local}))
parts.append(link("highlight3d", read("highlight3d.js"), to_three))
parts.append(link("studio3d", read("studio3d.js"), {**to_three, **local, **{f"three/addons/{a}": a for a in addons}}))
studio3d_bundle = "window.drampt3dModule = (() => {\nconst __m = {};\n" + "".join(parts) + "return __m['studio3d'];\n})();"
# A literal </script> inside the code would end the inline script early.
studio3d_bundle = studio3d_bundle.replace("</script", "<\\/script")

page = f"""<!DOCTYPE html>
<title>drampt sketchpad</title>
<meta name="claude:search" content="A drawing studio in the browser, in the style of Photoshop and Illustrator, with a 3D studio beside it. Draw with pressure brushes, layers and symmetry in 2D; in 3D, draw ink lines that stay lines in space and join into a drawing you can turn, or make forms, sculpt and light them. Dark interface around a white sheet or a pale 3D room.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
{css}{extra_css}
</style>
{body}
<script>{paper}</script>
<script>{studio3d_bundle}</script>
<script>{send_js}</script>
<script type="module">
{pf_code}
{app}
</script>
"""
open(out, "w", encoding="utf-8").write(page)
print("wrote", out, len(page), "chars")
