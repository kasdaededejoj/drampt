"""Builds the one-file test page from the plugin's editor files."""
import re, sys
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

page = f"""<title>drampt sketchpad</title>
<style>
{css}{extra_css}
</style>
{body}
<script>{paper}</script>
<script>{send_js}</script>
<script type="module">
{pf_code}
{app}
</script>
"""
open(out, "w", encoding="utf-8").write(page)
print("wrote", out, len(page), "chars")
