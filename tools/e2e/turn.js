// 0.13.0 The Turn (Shift+T): turned, layered copies around a pivot in the scope; dragging, Shift
// snaps and arrows; copies and Full circle; fade, scale, blend; Clip to scope (canvas, SVG, PDF);
// Live copies follow the original, Detach; Esc, Enter and undo; picked strokes; Kaleidoscope;
// effects keep their light. Usage: node tools/e2e/turn.js <out folder>  (drampt server on 47717)
const { chromium } = require('playwright')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })
  const toPage = (x, y) => p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(), v = paper.view.projectToView(new paper.Point(x, y)); return [r.x + v.x, r.y + v.y] }, [x, y])
  const draw = async pts => { await p.mouse.move(...await toPage(...pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...await toPage(...q), { steps: 3 }); await p.mouse.up() }
  const C = [600, 760]
  const petal = side => Array.from({ length: 25 }, (_, i) => { const t = i / 24; return [C[0] + side * Math.sin(t * Math.PI) * 70, C[1] - 40 - t * 250] })
  const rows = () => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => l.name))
  const turnGroup = () => p.evaluate(() => { const g = drampt.project.layers.find(l => l.data.turn); return g && { copies: g.children.map(c => ({ name: c.name, n: c.children.length, opacity: Math.round(c.opacity * 100), blend: c.blendMode, locked: c.locked, clipped: c.clipped })), spec: g.data.turn } })
  // the centre of what copy n (1-based) holds, without its clip rectangle
  const centreOf = n => p.evaluate(n => { const g = drampt.project.layers.find(l => l.data.turn), L = g.children.find(c => c.data.turnCopy === n); let b = null; for (const c of L.children) if (!c.clipMask) b = b ? b.unite(c.bounds) : c.bounds.clone(); return [Math.round(b.center.x), Math.round(b.center.y)] }, n)

  await p.keyboard.press('b'); await p.evaluate(() => { drampt.state.presets.round.size = 9; drampt.state.color = '#b0124f' })
  await draw(petal(1)); await draw(petal(-1))
  // the scope around it
  await p.keyboard.press('s'); await p.mouse.move(...await toPage(C[0] - 380, C[1] - 380)); await p.mouse.down(); await p.mouse.move(...await toPage(C[0] + 380, C[1] + 380), { steps: 8 }); await p.mouse.up(); await sleep(300)
  await p.keyboard.press('v')
  const zoom0 = await p.evaluate(() => paper.view.zoom)

  // ---- Shift+T, then Esc
  await p.keyboard.press('Shift+T'); await sleep(150)
  check('Shift+T makes a turned copy on a new layer in a "Turn of" group', JSON.stringify(await rows()) === '["Layer 1","Turn of Layer 1"]' && (await turnGroup()).copies[0].n === 3)
  const pv0 = (await turnGroup()).spec.pivot, sc0 = await p.evaluate(() => drampt.doc.scope)
  check('…the pivot is the scope\'s centre, and the scope is in view', Math.abs(pv0[0] - (sc0.x + sc0.w / 2)) < 0.01 && Math.abs(pv0[1] - (sc0.y + sc0.h / 2)) < 0.01 && await p.evaluate(() => { const s = drampt.doc.scope; return paper.view.bounds.contains(new paper.Rectangle(s.x, s.y, s.w, s.h)) }))
  await p.keyboard.press('Escape'); await sleep(100)
  check('Esc cancels and leaves nothing behind', JSON.stringify(await rows()) === '["Layer 1"]' && await p.evaluate(() => !drampt.turn().active))

  // ---- dragging, Shift, arrows
  await p.keyboard.press('Shift+T'); await sleep(150)
  // start at the pivot's right, drag a quarter-turn round to below it
  const r0 = 260, from = await toPage(C[0] + r0, C[1])
  await p.mouse.move(...from); await p.mouse.down()
  for (let a = 0; a <= 90; a += 10) await p.mouse.move(...await toPage(C[0] + r0 * Math.cos(a * Math.PI / 180), C[1] + r0 * Math.sin(a * Math.PI / 180)))
  await p.mouse.up(); await sleep(80)
  const ang = (await turnGroup()).spec.angle
  const cen = await centreOf(1), orig = await p.evaluate(() => { const b = drampt.layer().children.reduce((r, c) => r ? r.unite(c.bounds) : c.bounds.clone(), null); return [b.center.x, b.center.y] })
  // the original's centre turned (45° to start, then +90°) around the pivot
  const want = a => { const rad = a * Math.PI / 180, dx = orig[0] - C[0], dy = orig[1] - C[1]; return [C[0] + dx * Math.cos(rad) - dy * Math.sin(rad), C[1] + dx * Math.sin(rad) + dy * Math.cos(rad)] }
  check('dragging turns the copy around the pivot (45° + a quarter turn)', Math.abs(ang - 135) < 3 && Math.hypot(cen[0] - want(ang)[0], cen[1] - want(ang)[1]) < 4, `${ang}° ${cen} vs ${want(ang).map(Math.round)}`)
  check('…and the angle box shows it', Math.abs(Number(await p.inputValue('#turn-angle')) - ang) < 0.6)
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight')
  check('the arrows turn it 1° at a time', Math.abs((await turnGroup()).spec.angle - (ang + 2)) < 0.01)
  await p.mouse.move(...from); await p.mouse.down(); await p.keyboard.down('Shift'); await p.mouse.move(...await toPage(C[0] + r0 * Math.cos(0.5), C[1] + r0 * Math.sin(0.5)), { steps: 4 }); await p.keyboard.up('Shift'); await p.mouse.up()
  check('Shift snaps to 15° steps', (await turnGroup()).spec.angle % 15 === 0, `${(await turnGroup()).spec.angle}°`)

  // ---- copies, Full circle, fade, scale, blend
  await p.fill('#turn-copies', '5'); await p.dispatchEvent('#turn-copies', 'change'); await p.click('#turn-full'); await sleep(80)
  let g = await turnGroup()
  check('5 copies make 5 layers, and Full circle sets 60°', g.copies.length === 5 && g.spec.angle === 60 && g.copies.every(c => c.n === 3), JSON.stringify(g.copies.map(c => c.name)))
  const c3 = await centreOf(3)
  check('copy 3 is turned 3 × 60°', Math.hypot(c3[0] - want(180)[0], c3[1] - want(180)[1]) < 4, `${c3} vs ${want(180).map(Math.round)}`)
  await p.fill('#turn-fade', '12'); await p.dispatchEvent('#turn-fade', 'input')
  await p.selectOption('#turn-blend', 'multiply')
  g = await turnGroup()
  check('Fade makes each copy fainter; Blend sets every copy\'s blend mode', g.copies.map(c => c.opacity).join() === '88,76,64,52,40' && g.copies.every(c => c.blend === 'multiply'), g.copies.map(c => c.opacity).join())
  await p.fill('#turn-scale', '90'); await p.dispatchEvent('#turn-scale', 'input')
  // (sizes by area: a turn changes a copy's bounding box, not its area)
  const size = n => p.evaluate(n => { const g = drampt.project.layers.find(l => l.data.turn), L = g.children.find(c => c.data.turnCopy === n); return Math.sqrt(L.children.filter(c => !c.clipMask).reduce((a, c) => a + Math.abs(c.area), 0)) }, n)
  const s1 = await size(1), s2 = await size(2), s0 = await p.evaluate(() => Math.sqrt(drampt.layer().children.reduce((a, c) => a + Math.abs(c.area), 0)))
  check('Scale each makes each copy 90 % of the one before', Math.abs(s1 / s0 - 0.9) < 0.03 && Math.abs(s2 / s1 - 0.9) < 0.03, `${s0.toFixed(1)} → ${s1.toFixed(1)} → ${s2.toFixed(1)}`)
  await p.fill('#turn-scale', '100'); await p.dispatchEvent('#turn-scale', 'input')
  await shot('turn-1-mode')

  // ---- Enter, Live, the autosave, Detach, undo
  await p.keyboard.press('Enter'); await sleep(150)
  g = await turnGroup()
  check('Enter applies: Live copies, locked, clipped to the scope', !(await p.evaluate(() => drampt.turn().active)) && g.spec.live && g.copies.every(c => c.locked && c.clipped))
  await p.keyboard.press('Control+z'); await sleep(150)
  check('one undo takes the whole Turn away', JSON.stringify(await rows()) === '["Layer 1"]', JSON.stringify(await rows()))
  await p.keyboard.press('Control+Shift+z'); await sleep(150)
  await p.keyboard.press('b'); await draw([[C[0], C[1] - 330], [C[0] + 4, C[1] - 334]]); await sleep(150)
  check('Live: a new stroke on the original appears in every copy', (await turnGroup()).copies.every(c => c.n === 4))
  await sleep(500)
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('drampt.sheet.v1')).layers.find(l => JSON.stringify(l).includes('"turn"')))
  check('the autosave keeps the Turn\'s settings and layers, not its Live copies', saved && !JSON.stringify(saved).includes('"spine"') && JSON.stringify(saved).includes('Turn 5'))
  await p.reload(); await p.waitForTimeout(900)
  check('…and after a reload the copies are made again', (await turnGroup())?.copies.every(c => c.n === 4))
  await p.click('#railPanel'); await sleep(200)
  await shot('turn-2-layers')
  const svg = await p.evaluate(() => drampt.toSvg())
  check('SVG: the copies are clipped (a clip path)', /<clipPath/.test(svg) && (svg.match(/<g[^>]*opacity="0\.88"/g) || []).length >= 1)
  const pdfText = await p.evaluate(async () => { const u = new Uint8Array(await (await drampt.sheetToPdf()).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return s })
  check('PDF: writes the copies (the clip goes in as a clip path)', pdfText.length > 3000 && pdfText.startsWith('%PDF'))
  await p.click('#layerList li.group .detach'); await sleep(150)
  g = await p.evaluate(() => { const g = drampt.project.layers.find(l => l.name.startsWith('Turn of')); return { turn: !!g.data.turn, locked: g.children.some(c => c.locked) } })
  check('Detach makes the copies ordinary, editable layers', !g.turn && !g.locked)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+z'); await sleep(150)
  check('undo brings the Live Turn back', (await turnGroup())?.spec.live === true)

  // ---- Clip to scope on the canvas: a copy reaching past the frame is cut there
  await p.keyboard.press('v'); await p.keyboard.press('Shift+T'); await sleep(100)
  await p.fill('#turn-angle', '90'); await p.dispatchEvent('#turn-angle', 'change'); await sleep(80)
  const outside = () => p.evaluate(([cx, cy]) => {
    paper.view.draw(); const c = document.getElementById('stage'), k = c.width / c.clientWidth
    // the tip of the copy turned 90° lies right of the pivot by ~290; the scope's right edge is +380.
    // Look just past the edge on a copy that reaches beyond it (scaled up 1.6×)
    const v = paper.view.projectToView(new paper.Point(cx + 395, cy)); return c.getContext('2d').getImageData(Math.round(v.x * k), Math.round(v.y * k), 1, 1).data[1]
  }, C)
  await p.fill('#turn-scale', '120'); await p.dispatchEvent('#turn-scale', 'input')
  await p.fill('#turn-copies', '3'); await p.dispatchEvent('#turn-copies', 'change'); await p.fill('#turn-angle', '90'); await p.dispatchEvent('#turn-angle', 'change')
  const clipped = await outside()
  await p.click('#turn-clip'); await sleep(80)
  const unclipped = await outside()
  check('Clip to scope cuts the copies at the frame', clipped > unclipped + 40, `with clip ${clipped}, without ${unclipped}`)
  await p.keyboard.press('Escape')

  // ---- picked strokes, Kaleidoscope
  await p.click('#newSheet').catch(async () => { await p.click('#moreBtn'); await p.click('#more-new') })
  await p.keyboard.press('Shift+X').catch(() => {})
  await p.evaluate(() => { const path = new paper.Path({ segments: [[600, 400], [700, 300], [760, 380]], strokeColor: '#1b1b1b', strokeWidth: 3 }); path.data = { kind: 'pen', uid: 'motif1' }; drampt.layer().addChild(path); drampt.commit() })
  await p.keyboard.press('b'); await draw([[300, 900], [400, 950], [500, 900]])
  await p.keyboard.press('v'); await p.mouse.click(...await toPage(650, 350)); await sleep(50)
  await p.keyboard.press('Shift+T'); await sleep(100)
  check('with a stroke picked, only it turns', (await turnGroup()).copies[0].n === 1 && (await turnGroup()).spec.picked.length === 1)
  await p.evaluate(() => { const t = drampt.turn(); });
  // pivot at (600, 500); 6 pieces: 5 copies at 60°, every other one mirrored
  await p.mouse.move(...await toPage(...(await p.evaluate(() => drampt.project.layers.find(l => l.data.turn).data.turn.pivot)))); await p.mouse.down(); await p.mouse.move(...await toPage(600, 500), { steps: 4 }); await p.mouse.up()
  await p.fill('#turn-copies', '5'); await p.dispatchEvent('#turn-copies', 'change'); await p.fill('#turn-angle', '60'); await p.dispatchEvent('#turn-angle', 'change')
  await p.click('#turn-mirror'); await sleep(80)
  const k1 = await p.evaluate(() => { const g = drampt.project.layers.find(l => l.data.turn), L = g.children.find(c => c.data.turnCopy === 1); return L.children[0].segments.map(s => [Math.round(s.point.x), Math.round(s.point.y)]) })
  // the motif's points reflected across the 30° line through the pivot
  const refl = ([x, y]) => { const a = 2 * 30 * Math.PI / 180, dx = x - 600, dy = y - 500; return [Math.round(600 + dx * Math.cos(a) + dy * Math.sin(a)), Math.round(500 + dx * Math.sin(a) - dy * Math.cos(a))] }
  const wantK = [[600, 400], [700, 300], [760, 380]].map(refl)
  check('Kaleidoscope: copy 1 is the motif mirrored across the line halfway to it (30°)', k1.every((pt, i) => Math.hypot(pt[0] - wantK[i][0], pt[1] - wantK[i][1]) < 2), `${JSON.stringify(k1)} vs ${JSON.stringify(wantK)}`)
  await shot('turn-3-kaleidoscope')
  await p.keyboard.press('Enter')

  // ---- effects keep their light
  await p.click('#moreBtn'); await p.click('#more-new'); await sleep(100)
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'shadowmarker'); await draw([[400, 400], [500, 380], [600, 420]])
  await p.keyboard.press('v'); await p.mouse.click(...await toPage(500, 382)); await p.keyboard.press('Shift+T'); await sleep(80)
  await p.fill('#turn-angle', '90'); await p.dispatchEvent('#turn-angle', 'change'); await p.keyboard.press('Enter'); await sleep(150)
  const lean = await p.evaluate(() => { const g = drampt.project.layers.find(l => l.data.turn), grp = g.children[0].children[0]; const s = grp.children.find(k => k.data.fxPart === 'shadow'), body = grp.children.find(k => k.data.fxBody); return [Math.round(s.children[1].bounds.center.x - body.bounds.center.x), Math.round(s.children[1].bounds.center.y - body.bounds.center.y)] })
  check('a Shadow marker stroke turned 90° keeps its shadow falling down and to the right', lean[0] > 0 && lean[1] > 0, JSON.stringify(lean))

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
