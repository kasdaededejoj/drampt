// 0.11.0 effects: Drop shadow, Glow, Echo, Outline, Grain, Gradient and Adjust, on a brush, a
// selection and a layer; the effect brushes; editing, undo, reload and exports keeping them.
// Usage: node tools/e2e/effects.js <out folder>   (drampt server running on 47717)
const { chromium } = require('playwright')
const zlib = require('zlib')
const out = process.argv[2]
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(700)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })

  const toPage = (x, y) => p.evaluate(([x, y]) => { const r = document.getElementById('stage').getBoundingClientRect(), v = paper.view.projectToView(new paper.Point(x, y)); return [r.x + v.x, r.y + v.y] }, [x, y])
  const wave = async (x, y, { n = 24, amp = 60, step = 26 } = {}) => {
    const [x0, y0] = await toPage(x, y); await p.mouse.move(x0, y0); await p.mouse.down()
    for (let k = 1; k <= n; k++) { const [a, c] = await toPage(x + k * step, y + Math.sin(k / 4) * amp); await p.mouse.move(a, c) }
    await p.mouse.up(); await p.waitForTimeout(60)
  }
  const clickAt = async (x, y, opts) => { const [a, c] = await toPage(x, y); await p.mouse.click(a, c, opts) }
  // what each top item on the active layer is made of
  const parts = () => p.evaluate(() => drampt.layer().children.map(c => (c.children || []).map(k => k.data.fxPart || (k.data.fxBody ? 'body' : '?')).join(',') || c.className))
  const top = i => p.evaluate(i => { const c = drampt.layer().children.at(i); return { fx: (c.data.fx || []).filter(e => e.on !== false).map(e => e.type), parts: (c.children || []).map(k => k.data.fxPart || 'body') } }, i)
  const newSheet = async () => { await p.click('#moreBtn'); await p.click('#more-new'); await p.waitForTimeout(100) }
  const openFx = async () => { if (!(await p.isVisible('#fxPanel'))) await p.click('#railFx'); await p.waitForTimeout(120) }

  // ---- 1. The effect brushes: each stroke wears its effects
  await p.keyboard.press('b')
  const brushes = { glowpen: ['glow'], neon: ['glow', 'glow'], shadowmarker: ['shadow'], grainpencil: ['grain'], spray: ['grain'], echobrush: ['echo'] }
  const colors = { glowpen: '#00b3ff', neon: '#ff2a6d', shadowmarker: '#f3c623', grainpencil: '#2b2b2b', spray: '#6c3483', echobrush: '#1f2f6b' }
  let i = 0
  for (const [name, want] of Object.entries(brushes)) {
    await p.selectOption('#opt-preset', name)
    await p.evaluate(c => { drampt.state.color = c }, colors[name])
    await wave(180, 180 + i++ * 230)
    const t = await top(-1)
    check(`${name}: the stroke wears ${want.join(' + ')}`, JSON.stringify(t.fx) === JSON.stringify(want) && want.every(w => t.parts.includes(w)) && t.parts.includes('body'), JSON.stringify(t))
  }
  const neon = await p.evaluate(() => { const g = drampt.layer().children[1]; const body = g.children.find(k => k.data.fxBody); return { core: body.fillColor.toCSS(true), glow: g.children.find(k => k.data.fxPart === 'glow').data.shade[0] } })
  check('Neon tube: a white core with a glow in your colour', neon.core === '#ffffff' && neon.glow === '#ff2a6d', JSON.stringify(neon))
  check('the Brush menu lists the effect brushes under their own heading', await p.evaluate(() => [...document.querySelectorAll('#opt-preset optgroup option')].map(o => o.textContent).join(',')) === 'Glow pen,Neon tube,Shadow marker,Grain pencil,Spray,Echo brush')
  check('an effect brush shows its effects in the options bar', (await p.textContent('#opt-fx')).includes('Echo'))
  await p.mouse.move(1300, 450)
  await shot('effects-1-brushes')

  // ---- 2. Undo, autosave and reload keep the effects; the saved sheet holds no parts
  const signature = () => p.evaluate(() => drampt.layer().children.map(c => (c.children || []).map(k => `${k.data.fxPart || 'body'}:${Math.round(k.bounds.width)}x${Math.round(k.bounds.height)}`).join('|')).join(' / '))
  const before = await signature()
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150)
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(250)
  check('undo and redo bring the effects back exactly', (await signature()) === before)
  await p.waitForTimeout(500)
  const saved = await p.evaluate(() => localStorage.getItem('drampt.sheet.v1'))
  check('the autosave holds the strokes, not their effect parts', saved && !saved.includes('fxPart') && !saved.includes('"dots"') && saved.includes('"fx"'), `${saved?.length} chars`)
  await p.reload(); await p.waitForTimeout(900)
  check('after a reload the effects are back exactly', (await signature()) === before)

  // ---- 3. Exports: SVG filters, the PNG lit by the glow, the PDF with pictures and vector paths
  const svg = await p.evaluate(() => drampt.toSvg())
  check('SVG: shadow and glow are real filters (feGaussianBlur)', (svg.match(/<filter /g) || []).length >= 4 && svg.includes('feGaussianBlur') && svg.includes('filter="url(#fx'))
  check('SVG: grain is vector dots, echo plain paths, nothing of Paper\'s bookkeeping', /<path d="M[\d.]+,[\d.]+a/.test(svg) && !svg.includes('data-paper-data') && (svg.match(/<svg/g) || []).length === 1)
  const lit = await p.evaluate(async () => {
    const c = document.createElement('canvas'), img = new Image()
    img.src = URL.createObjectURL(await drampt.toPngBlob()); await img.decode()
    c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    // the Glow pen's line runs at y = 180 (sheet px; the PNG is 2×): look just above and below it
    const k = img.width / drampt.exportArea().w
    const px = (x, y) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data]
    const near = px(180, 180 - 9), far = px(180, 180 - 60)
    return { near, far }
  })
  check('PNG: pixels beside the Glow pen\'s line are lit blue, further out white', lit.near[0] < 245 && lit.near[2] > lit.near[0] + 8 && lit.far.slice(0, 3).every(v => v > 250), JSON.stringify(lit))
  const pdf = Buffer.from(await p.evaluate(async () => { const u = new Uint8Array(await (await drampt.sheetToPdf()).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }), 'base64')
  const text = pdf.toString('latin1')
  const content = text.match(/4 0 obj\n<< \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/)
  const ops = content ? zlib.inflateSync(pdf.subarray(content.index + content[0].length, content.index + content[0].length + Number(content[1]))).toString('latin1') : ''
  check('PDF: shadows and glows are pictures with transparency (SMask)', (text.match(/\/SMask \d+ 0 R/g) || []).length >= 4)
  check('PDF: the strokes, echoes and grain dots are vector paths', (ops.match(/ c\n/g) || []).length > 5000 && ops.includes(' Do'), `${(ops.match(/ c\n/g) || []).length} curves`)

  // ---- 4. The Effects panel on a selection: presets, each effect, sliders
  await newSheet()
  await p.evaluate(() => { drampt.state.presets.round.size = 24; drampt.state.color = '#e2412e' })
  await p.selectOption('#opt-preset', 'round')
  await wave(250, 400, { amp: 80, step: 28 })
  await p.keyboard.press('v'); await clickAt(250 + 28 * 8, 400 + Math.sin(2) * 80)
  await openFx()
  check('picking a stroke points the panel at the selection', await p.getAttribute('#fx-target-selection', 'aria-pressed') === 'true')
  await p.click('#fx-preset-cut-paper'); await p.waitForTimeout(150)
  check('Cut paper puts an outline and a shadow under the stroke', JSON.stringify((await top(0)).parts) === JSON.stringify(['shadow', 'outline', 'body']))
  for (const type of ['glow', 'echo', 'grain']) await p.check(`#fx-${type}-0`)
  await p.waitForTimeout(200)
  check('ticking Glow, Echo and Grain adds their parts in Photoshop\'s order', JSON.stringify((await top(0)).parts) === JSON.stringify(['shadow', 'glow', 'echo', 'outline', 'body', 'grain']), JSON.stringify((await top(0)).parts))
  await shot('effects-2-panel-selection')
  const glowW = () => p.evaluate(() => drampt.layer().children[0].children.find(k => k.data.fxPart === 'glow').bounds.width)
  const w0 = await glowW()
  await p.click('#fx-glow-0-open'); await p.$eval('#fx-glow0-size', el => { el.value = 60; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
  check('a bigger glow size makes a wider glow', (await glowW()) > w0 + 60, `${Math.round(w0)} → ${Math.round(await glowW())}`)
  const echoes = () => p.evaluate(() => drampt.layer().children[0].children.find(k => k.data.fxPart === 'echo').children.length)
  await p.click('#fx-echo-0-open'); await p.$eval('#fx-echo0-count', el => { el.value = 9; el.dispatchEvent(new Event('change', { bubbles: true })) })
  check('Echoes: 9 gives nine copies', (await echoes()) === 9)
  const dots = () => p.evaluate(() => drampt.layer().children[0].children.find(k => k.data.fxPart === 'grain').data.dots.length / 4)
  const d0 = await dots()
  await p.click('#fx-grain-0-open'); await p.$eval('#fx-grain0-amount', el => { el.value = 95; el.dispatchEvent(new Event('change', { bubbles: true })) })
  check('more grain gives more dots', (await dots()) > d0 * 1.5, `${d0} → ${await dots()}`)
  await p.uncheck('#fx-glow-0'); await p.waitForTimeout(100)
  check('unticking Glow takes its part off (its settings stay for next time)', !(await top(0)).parts.includes('glow') && await p.evaluate(() => drampt.layer().children[0].data.fx.find(e => e.type === 'glow').size === 60))
  await p.click('#fx-clear'); await p.waitForTimeout(100)
  check('None takes every effect off: the stroke is a plain stroke again', await p.evaluate(() => drampt.layer().children[0].className === 'Path' && !drampt.layer().children[0].data.fx))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150)
  check('…and undo puts them back', (await top(0)).parts.includes('grain'))

  // ---- 5. Editing a stroke with effects
  await p.keyboard.press('a'); await clickAt(250 + 28 * 8, 400 + Math.sin(2) * 80); await p.waitForTimeout(100)
  const spine = await p.evaluate(() => drampt.spineInfo())
  check('Direct Selection shows the stroke\'s core points, not its effects', spine && spine.points > 2 && spine.points < 20, JSON.stringify(spine && spine.points))
  const shadowBefore = await p.evaluate(() => drampt.layer().children[0].children.find(k => k.data.fxPart === 'shadow').bounds.center.y)
  const [ax, ay] = spine.anchors[Math.floor(spine.anchors.length / 2)]
  const [sx, sy] = await toPage(ax, ay); await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx, sy + 120, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(150)
  const shadowAfter = await p.evaluate(() => drampt.layer().children[0].children.find(k => k.data.fxPart === 'shadow').bounds.center.y)
  check('reshaping the stroke reshapes its shadow too', shadowAfter > shadowBefore + 20, `${Math.round(shadowBefore)} → ${Math.round(shadowAfter)}`)
  check('…and the grain is made again for the new shape', (await top(0)).parts.includes('grain'))

  // erase across the middle of a glowing stroke
  await newSheet()
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'glowpen'); await p.evaluate(() => { drampt.state.color = '#00b3ff' })
  const [l1, l2] = [await toPage(200, 500), await toPage(1000, 500)]
  await p.mouse.move(...l1); await p.mouse.down(); await p.mouse.move(...l2, { steps: 20 }); await p.mouse.up()
  const area0 = await p.evaluate(() => Math.abs(drampt.layer().children[0].children.find(k => k.data.fxBody).area))
  await p.keyboard.press('e'); await p.evaluate(() => { drampt.state.eraser.size = 120; drampt.state.eraser.mode = 'area' })
  const [e1, e2] = [await toPage(600, 380), await toPage(600, 620)]
  await p.mouse.move(...e1); await p.mouse.down(); await p.mouse.move(...e2, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(150)
  const cut = await p.evaluate(() => {
    const g = drampt.layer().children[0], body = g.children.find(k => !k.data.fxPart), glow = g.children.find(k => k.data.fxPart === 'glow')
    const copy = glow?.children.find(c => !c.data.fxPad)
    return { area: Math.round(Math.abs(body.area)), halves: body.children?.length || 1, glowHalves: copy?.children?.length || 1, glowArea: Math.round(Math.abs(copy?.area || 0)) }
  })
  check('erasing across a glowing line leaves two glowing halves', cut.halves === 2 && cut.glowHalves === 2 && cut.area < area0 * 0.95 && cut.glowArea === cut.area, JSON.stringify({ area0: Math.round(area0), ...cut }))

  // symmetry: the twin's shadow falls the mirrored way
  await newSheet()
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'shadowmarker')
  await p.click('#opt-symmetry')
  await wave(150, 600, { n: 12, amp: 40, step: 25 })
  const lean = await p.evaluate(() => drampt.layer().children.map(g => { const s = g.children.find(k => k.data.fxPart === 'shadow'), body = g.children.find(k => k.data.fxBody); return Math.round(s.children[1].bounds.center.x - body.bounds.center.x) }))
  check('Symmetry: the twin\'s shadow falls the mirrored way', lean.length === 2 && lean[0] > 0 && lean[1] < 0, JSON.stringify(lean))
  await p.click('#opt-symmetry')
  await shot('effects-3-symmetry')

  // Free Transform: turning a stroke keeps its shadow falling down and to the right
  await p.keyboard.press('v'); await clickAt(150 + 25 * 6, 600 + Math.sin(1.5) * 40)
  await p.keyboard.press('t')
  const fb = await p.evaluate(() => { const b = drampt.layer().children[0].bounds; return [b.center.x, b.center.y, b.right] })
  const [cx, cy] = await toPage(fb[0], fb[1]); const [rx] = await toPage(fb[2] + 60, fb[1])
  await p.mouse.move(rx, cy); await p.mouse.down()
  for (let a = 0; a <= 90; a += 10) { const r = rx - cx; await p.mouse.move(cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)) }
  await p.mouse.up(); await p.keyboard.press('Enter'); await p.waitForTimeout(150)
  const fall = await p.evaluate(() => { const g = drampt.layer().children[0]; const s = g.children.find(k => k.data.fxPart === 'shadow'), body = g.children.find(k => k.data.fxBody); return [Math.round(s.children[1].bounds.center.x - body.bounds.center.x), Math.round(s.children[1].bounds.center.y - body.bounds.center.y), Math.round(body.bounds.height)] })
  check('Free Transform turns the stroke; the light still comes from the upper left', fall[2] > 200 && fall[0] > 0 && fall[1] > 0, JSON.stringify(fall))

  // ---- 6. A layer's shadow is made of the layer as one piece
  await newSheet()
  await p.evaluate(() => {
    const L = drampt.layer()
    // two overlapping bars and one alone; the shadow falls straight down 60 px
    for (const r of [[200, 300, 400, 40], [200, 300, 400, 40], [700, 300, 300, 40]]) L.addChild(new paper.Path.Rectangle({ rectangle: r, fillColor: '#000' }))
    drampt.commit()
  })
  await p.click('#railPanel'); await p.click('#railFx')
  await p.click('#fx-target-layer'); await p.check('#fx-shadow-0')      // a newly ticked effect opens
  for (const [k, v] of [['angle', 90], ['distance', 60], ['softness', 0], ['opacity', 50]]) await p.$eval(`#fx-shadow0-${k}`, (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })) }, v)
  const shade = await p.evaluate(() => {
    paper.view.draw()
    const c = document.getElementById('stage'), g = c.getContext('2d'), k = c.width / c.clientWidth
    const at = (x, y) => { const v = paper.view.projectToView(new paper.Point(x, y)); return g.getImageData(Math.round(v.x * k), Math.round(v.y * k), 1, 1).data[0] }
    return { overlap: at(400, 375), alone: at(850, 375) }
  })
  check('a layer shadow under two overlapping strokes is one shadow, not two', Math.abs(shade.overlap - shade.alone) <= 6 && shade.alone < 225, JSON.stringify(shade))
  await shot('effects-4-layer-shadow')
  const lsvg = await p.evaluate(() => drampt.toSvg())
  check('SVG: the layer\'s shadow is a filter on the layer (feOffset + merge with the layer)', /<g[^>]*filter="url\(#fx\d+\)"/.test(lsvg) && lsvg.includes('feOffset') && lsvg.includes('SourceGraphic'))
  await p.keyboard.press('Escape')

  // ---- 7. The brush target, Shift+[ ], and a saved preset
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'round')
  await openFx()
  check('with nothing picked the panel points at the brush', await p.getAttribute('#fx-target-brush', 'aria-pressed') === 'true' && (await p.textContent('#fx-on')).includes('Round'))
  await p.click('#fx-preset-neon'); await p.waitForTimeout(100)
  check('a preset on the brush: the Round brush now draws with Neon', await p.evaluate(() => drampt.state.presets.round.fx.length === 2))
  const g0 = await p.evaluate(() => drampt.state.presets.round.fx[0].size)
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+BracketRight'); await p.keyboard.press('Shift+BracketRight')
  check('Shift+] grows the first effect\'s main amount (glow size)', await p.evaluate(() => drampt.state.presets.round.fx[0].size) > g0)
  await openFx()
  await p.click('#fx-save'); await p.fill('#fx-save-name', 'My neon'); await p.press('#fx-save-name', 'Enter')
  await p.reload(); await p.waitForTimeout(800)
  await openFx()
  check('a saved preset comes back after a reload', (await p.textContent('.fx-presets')).includes('My neon'))
  await p.keyboard.press('Escape')

  // ---- 8. Adjust a pasted picture
  await newSheet()
  await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300
    const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 400, 0); gr.addColorStop(0, '#e2412e'); gr.addColorStop(1, '#2c6fbb'); g.fillStyle = gr; g.fillRect(0, 0, 400, 300)
    const blob = await new Promise(r => c.toBlob(r, 'image/png'))
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'swatch.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
  })
  await p.waitForTimeout(800)
  await p.keyboard.press('v'); await clickAt(600, 800)
  await openFx()
  check('picking a picture shows Adjust', await p.isVisible('#fx-adjust-saturation'))
  const red = () => p.evaluate(() => { paper.view.draw(); const c = document.getElementById('stage'), k = c.width / c.clientWidth, b = drampt.layer().children[0].bounds, v = paper.view.projectToView(b.leftCenter.add([20, 0])); return [...c.getContext('2d').getImageData(Math.round(v.x * k), Math.round(v.y * k), 1, 1).data].slice(0, 3) })
  const c0 = await red()
  await p.click('#fx-adjust-bw'); await p.waitForTimeout(150)
  const c1 = await red()
  check('Black & white turns the picture grey', c0[0] - c0[2] > 80 && Math.abs(c1[0] - c1[2]) < 8, `${c0} → ${c1}`)
  await shot('effects-5-adjust')
  const imgSvg = await p.evaluate(() => drampt.toSvg())
  check('the export carries the adjusted picture; the original is kept', imgSvg.includes('<image') && await p.evaluate(() => !!drampt.layer().children[0].source))
  await p.click('#fx-adjust-reset'); await p.waitForTimeout(100)
  check('Reset brings the colour back', (await red())[0] - (await red())[2] > 80)

  // ---- 9. Full layout: the Effects panel sits under Layers
  await p.click('#moreBtn'); await p.click('#more-full'); await p.waitForTimeout(300)
  check('Full layout: the Effects panel is under Layers', await p.isVisible('#panelFx') && await p.evaluate(() => document.getElementById('panelFx').getBoundingClientRect().top > document.getElementById('panelLayers').getBoundingClientRect().top))
  await newSheet().catch(() => {})
  await p.click('#newSheet')
  await p.keyboard.press('b'); await p.selectOption('#opt-preset', 'neon'); await p.evaluate(() => { drampt.state.color = '#ff2a6d' })
  await wave(200, 700, { amp: 120, step: 30 })
  await p.mouse.move(700, 120)
  await shot('effects-6-full-layout')
  await p.click('#layoutBtn')

  // ---- 10. Speed: 200 glowing strokes still draw quickly
  const ms = await p.evaluate(() => {
    const L = drampt.layer()
    for (let i = 0; i < 200; i++) {
      const path = new paper.Path({ segments: [[100 + (i % 20) * 50, 100 + Math.floor(i / 20) * 140], [140 + (i % 20) * 50, 180 + Math.floor(i / 20) * 140]], strokeColor: '#ff2a6d', strokeWidth: 4, strokeCap: 'round' })
      L.addChild(path)
      drampt.fx.setFx(path, [drampt.fx.effect('glow')])
    }
    // a full redraw each time (Paper skips one when nothing changed), finished on the GPU before the clock stops
    const g = document.getElementById('stage').getContext('2d')
    const frame = () => { paper.view._needsUpdate = true; paper.view.update(); g.getImageData(0, 0, 1, 1) }
    frame()
    const t0 = performance.now(); for (let k = 0; k < 10; k++) frame(); return (performance.now() - t0) / 10
  })
  check('200 glowing strokes redraw in under 16 ms a frame', ms < 16, `${ms.toFixed(1)} ms`)

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
