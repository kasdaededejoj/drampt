// The 3D studio: toggle, add, from-drawing, gizmo, finishes, lighting, send.
// Usage: node tools/e2e/3d.js <out folder>   (drampt server running on 47717; run from
// the folder the server saves into, so the .glb can be checked)
const { chromium } = require('playwright')
const fs = require('fs')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(500)
  const webgl = await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  if (!webgl) { console.log('STOP  WebGL is not available in this browser, so the 3D test cannot run.'); process.exit(2) }
  try { await p.evaluate(() => { localStorage.removeItem('drampt.scene.v1') }) } catch (_) {}
  await p.reload(); await p.waitForTimeout(500)
  if (await p.evaluate(() => drampt.is3d())) await p.click('#mode2d')
  await p.click('#newSheet')

  // A closed 2D shape to build from: a skirt panel drawn with the Pen.
  const box = async () => (await p.$('#stage')).boundingBox()
  const toPage = async (x, y) => { const bx = await box(); const v = await p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]); return [bx.x + v[0], bx.y + v[1]] }
  await p.keyboard.press('p')
  for (const pt of [[480, 300], [720, 300], [880, 1100], [320, 1100], [480, 300]]) { const [x, y] = await toPage(...pt); await p.mouse.click(x, y) }
  await p.keyboard.press('v'); { const [x, y] = await toPage(600, 300); await p.mouse.click(x, y) }
  const items2d = await p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => l.children.length).join(','))
  await p.screenshot({ path: out + '/3d-0-toggle-2d.png', clip: { x: 0, y: 0, width: 1440, height: 60 } })

  // Toggle on
  await p.click('#mode3d'); await p.waitForTimeout(1200)
  check('2D → 3D shows the 3D studio', await p.evaluate(() => drampt.is3d() && !document.getElementById('stage3d').hidden))
  await p.screenshot({ path: out + '/3d-0-toggle-3d.png', clip: { x: 0, y: 0, width: 1440, height: 60 } })

  // Shift+A menu: every primitive and the dress form
  const count = () => p.evaluate(() => drampt3d.descs().length)
  for (const id of ['dressform', 'box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule']) {
    const n = await count()
    await p.keyboard.press('Shift+A'); await p.click(`#add-${id}`); await p.waitForTimeout(80)
    check(`Add ${id}`, (await count()) === n + 1)
  }
  check('Outliner lists everything', (await p.$$('#outliner li')).length === await count())
  // keep the dress form and two pieces for the hero shot
  await p.evaluate(() => { const keep = new Set(['dressform', 'box', 'sphere']); const drop = drampt3d.descs().filter(d => !keep.has(d.type)).map(d => d.id); drampt3d.select(drop) })
  await p.keyboard.press('Delete')
  await p.evaluate(() => { const d = drampt3d.descs(); drampt3d.select([d.find(x => x.type === 'sphere').id]) })
  await p.click('.swatches button[title="#2c6fbb"]')
  await p.evaluate(() => { const d = drampt3d.descs(); drampt3d.select([d.find(x => x.type === 'box').id]) })
  await p.click('.swatches button[title="#d7c4a3"]'); await p.selectOption('#prop-finish', 'leather')
  await p.evaluate(() => drampt3d.select([])); await p.keyboard.press('f'); await p.waitForTimeout(400)
  await p.screenshot({ path: out + '/3d-1-studio.png' })

  // From your drawing: the 2D shape is still selected
  for (const mode of ['extrude', 'inflate', 'revolve']) {
    const n = await count()
    await p.keyboard.press('Shift+A'); await p.click(`#add-${mode}`); await p.waitForTimeout(300)
    const size = await p.evaluate(() => { const d = drampt3d.descs().at(-1); const o = drampt3d.objects.get(d.id); const THREE_box = o.children[0].geometry; THREE_box.computeBoundingBox(); const bb = THREE_box.boundingBox; return [d.type, +(bb.max.x - bb.min.x).toFixed(1), +(bb.max.y - bb.min.y).toFixed(1), +(bb.max.z - bb.min.z).toFixed(1)] })
    check(`From your drawing: ${mode}`, (await count()) === n + 1 && size[0] === mode && size.slice(1).every(v => v > 0.5), JSON.stringify(size))
  }
  await p.evaluate(() => { const d = drampt3d.descs(); drampt3d.select(d.filter(x => ['dressform', 'box', 'sphere'].includes(x.type)).map(x => x.id)) })
  await p.keyboard.press('h'); await p.evaluate(() => drampt3d.select([])); await p.keyboard.press('f'); await p.waitForTimeout(400)
  await p.screenshot({ path: out + '/3d-2-from-drawing.png' })
  await p.keyboard.press('Alt+h')

  // Gizmo: W, E, R; drag the centre handle; undo
  const target = await p.evaluate(() => drampt3d.descs().find(d => d.type === 'inflate').id)
  await p.evaluate(id => drampt3d.select([id]), target)
  await p.keyboard.press('f'); await p.waitForTimeout(300)
  for (const [key, mode] of [['e', 'rotate'], ['r', 'scale'], ['w', 'translate']]) {
    await p.keyboard.press(key); await p.waitForTimeout(150)
    check(`${key.toUpperCase()} shows the ${mode} gizmo`, await p.evaluate(m => drampt3d.gizmo.mode === m && !!drampt3d.gizmo.object, mode))
    await p.screenshot({ path: out + `/3d-3-gizmo-${mode}.png` })
  }
  const centre = await p.evaluate(id => { const o = drampt3d.objects.get(id); const v = o.getWorldPosition(new o.position.constructor()).project(drampt3d.camera()); const c = drampt3d.renderer.domElement.getBoundingClientRect(); return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height] }, target)
  const before = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).position.join(','), target)
  await p.mouse.move(centre[0] + 40, centre[1] - 3); await p.waitForTimeout(100)   // the X arrow
  await p.mouse.down(); await p.mouse.move(centre[0] + 160, centre[1] - 3, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(200)
  const after = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).position.join(','), target)
  check('Dragging the gizmo moves the object', before !== after, `${before} → ${after}`)
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100)
  const undone = await p.evaluate(id => drampt3d.descs().find(d => d.id === id).position.join(','), target)
  check('Undo restores the position', undone === before, undone)
  await p.fill('#prop-pos-y', '40'); await p.press('#prop-pos-y', 'Enter')
  check('Typing a position moves it', await p.evaluate(id => drampt3d.objects.get(id).position.y === 40, target))

  // Finishes: one row of spheres
  await p.evaluate(() => drampt3d.select(drampt3d.descs().map(d => d.id))); await p.keyboard.press('h')
  const finishes = ['cotton', 'satin', 'leather', 'denim', 'metal', 'sheer']
  const ids = []
  for (const f of finishes) {
    await p.keyboard.press('Shift+A'); await p.click('#add-sphere'); await p.waitForTimeout(60)
    await p.click('.swatches button[title="#7a1f1f"]'); await p.selectOption('#prop-finish', f)
    ids.push(await p.evaluate(() => drampt3d.descs().at(-1).id))
  }
  const mats = await p.evaluate(ids => ids.map(id => { const m = drampt3d.objects.get(id).children[0].material; return [m.roughness, m.metalness, m.sheen, m.transmission] }), ids)
  check('Finish presets change the material', new Set(mats.map(m => m.join())).size === finishes.length, JSON.stringify(mats))
  await p.evaluate(() => drampt3d.select([])); await p.keyboard.press('f'); await p.waitForTimeout(400)
  await p.screenshot({ path: out + '/3d-4-finishes.png' })

  // Lighting presets on the dress form scene
  await p.evaluate(ids => drampt3d.select(ids), ids); await p.keyboard.press('Delete')
  await p.keyboard.press('Alt+h')
  await p.evaluate(() => drampt3d.select(drampt3d.descs().filter(d => !['dressform', 'box', 'sphere'].includes(d.type)).map(d => d.id)))
  await p.keyboard.press('h'); await p.evaluate(() => drampt3d.select([])); await p.keyboard.press('f'); await p.waitForTimeout(300)
  for (const L of ['studio', 'sun', 'runway']) {
    await p.selectOption('#prop-lighting', L); await p.waitForTimeout(400)
    check(`Lighting: ${L}`, await p.evaluate(L => drampt3d.settings().lighting === L, L))
    await p.screenshot({ path: out + `/3d-5-lighting-${L}.png` })
  }
  await p.selectOption('#prop-lighting', 'studio')

  // Send: PNG + SVG + GLB
  await p.fill('#note', 'Dress form and pieces, from 3D'); await p.click('#send'); await p.waitForTimeout(2500)
  const sent = await p.textContent('#status')
  const glbPath = (sent.match(/(drampt-sketches\/sketch-[\d-]+)\.png/) || [])[1]
  const glbOk = glbPath && fs.existsSync(glbPath + '.glb') && fs.readFileSync(glbPath + '.glb').subarray(0, 4).toString() === 'glTF'
  check('Send saves PNG, SVG and a glTF .glb', /and \.glb/.test(sent) && glbOk, sent)

  // Send to 2D
  const layersBefore = await p.evaluate(() => drampt.project.layers.filter(l => l.data.content).length)
  await p.click('#sendTo2d'); await p.waitForTimeout(1200)
  const layersAfter = await p.evaluate(() => drampt.project.layers.filter(l => l.data.content).length)
  check('Send to 2D adds one image layer and shows 2D', !await p.evaluate(() => drampt.is3d()) && layersAfter === layersBefore + 1)
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'fineliner')
  const dr = async pts => { const [x0, y0] = await toPage(...pts[0]); await p.mouse.move(x0, y0); await p.mouse.down(); for (const pt of pts.slice(1)) { const [x, y] = await toPage(...pt); await p.mouse.move(x, y, { steps: 10 }) } await p.mouse.up() }
  await dr([[520, 640], [470, 900], [440, 1200]]); await dr([[700, 640], [760, 900], [800, 1200]]); await dr([[440, 1200], [620, 1230], [800, 1200]])
  await p.keyboard.press('Control+0'); await p.waitForTimeout(200)
  await p.screenshot({ path: out + '/3d-6-send-to-2d.png' })
  const kept = await p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => l.children.length).join(','))
  check('The 2D drawing survived the trip to 3D', kept.startsWith(items2d), `${items2d} → ${kept}`)

  // Reload restores the scene
  const n3 = await p.evaluate(() => JSON.parse(localStorage.getItem('drampt.scene.v1')).descs.length)
  await p.reload(); await p.waitForTimeout(600); await p.click('#mode3d'); await p.waitForTimeout(1000)
  check('Reload restores the 3D scene', (await count()) === n3, `${n3} objects`)

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
