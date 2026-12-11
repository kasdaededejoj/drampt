// 1.1.11 Alt+Q panels: point at something and press Alt+Q, right-click a button or row, or
// long-press on a touch screen, for its deeper options. The panel opens beside its target and
// never covers it; it moves by its title; the pin keeps it open, and in place, after a reload;
// Alt+Q again, Esc or a click outside closes it; one unpinned panel at a time. On the 2D canvas
// right-click stays the brush wheel; Ctrl + right-drag stays the History dial; in 3D a right-click
// on a piece opens its panel and a right-drag still turns the view.
// Usage: node tools/e2e/extend.js <out folder>   (drampt server running on 47717; run it from the
// server's folder; 3D needs WebGL)
const { chromium, devices } = require('playwright')
const out = process.argv[2]
const URL = 'http://127.0.0.1:47717/'
const checks = []
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto(URL); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.layout', 'full'); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(800)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })
  const rect = sel => p.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom } }, sel)
  const panels = () => p.evaluate(() => [...document.querySelectorAll('.xpanel:not([hidden])')].map(e => e.dataset.key))
  const mid = async sel => { const r = await rect(sel); return [r.x + r.w / 2, r.y + r.h / 2] }
  const overlap = (a, c) => a.x < c.r && c.x < a.r && a.y < c.b && c.y < a.b

  // ---- Alt+Q over a tool button
  await p.mouse.move(...await mid('#tool-brush'))
  await p.keyboard.press('Alt+q'); await sleep(80)
  check('Alt+Q over the Brush button opens its panel', (await panels()).join() === 'tool:brush', (await panels()).join())
  const pr = await rect('.xpanel'), br = await rect('#tool-brush')
  check('…beside the button, not over it, inside the window', !overlap(pr, br) && pr.x >= 0 && pr.r <= 1440 && pr.b <= 900, JSON.stringify(pr))
  const text = await p.$eval('.xpanel', e => e.innerText)
  check('…with a plain line on what it does and its key', /Shift-click/.test(text) && /\bB\b/.test(text))
  await shot('extend-1-alt-q')
  await p.keyboard.press('Alt+q'); await sleep(60)
  check('Alt+Q again closes it', (await panels()).length === 0)
  await p.keyboard.press('Alt+q'); await sleep(60)
  await p.keyboard.press('Escape'); await sleep(60)
  check('Esc closes it', (await panels()).length === 0)

  // ---- right-click a top-bar button
  await p.mouse.click(...await mid('#cleanseBtn'), { button: 'right' }); await sleep(80)
  check('right-click on a button opens its panel', (await panels()).join() === 'btn:cleanseBtn')
  check('…with a "Use it" button', await p.$eval('.xpanel', e => [...e.querySelectorAll('button')].some(b => b.textContent === 'Use it')))
  await p.mouse.click(...await mid('#copyPng'), { button: 'right' }); await sleep(80)
  check('one unpinned panel at a time', (await panels()).join() === 'btn:copyPng')
  await p.mouse.click(720, 880); await sleep(60)
  check('a click outside closes it', (await panels()).length === 0)

  // ---- over the canvas: the current tool's panel; right-press there is still the brush wheel
  await p.mouse.move(700, 450)
  await p.keyboard.press('Alt+q'); await sleep(80)
  check('Alt+Q over the 2D canvas opens the current tool\'s panel', (await panels()).join() === 'tool:brush')
  const cp = await rect('.xpanel')
  check('…beside the pointer, not under it', !(cp.x < 700 && 700 < cp.r && cp.y < 450 && 450 < cp.b))
  await p.keyboard.press('Escape')
  await p.mouse.move(700, 450); await p.mouse.down({ button: 'right' }); await sleep(450)
  check('right-click and hold on the 2D canvas is still the brush wheel', await p.isVisible('#brushWheel') && (await panels()).length === 0)
  await p.mouse.up({ button: 'right' }); await p.keyboard.press('Escape'); await sleep(60)
  await p.keyboard.press('q'); await sleep(60)
  check('Q (no Alt) still opens the wheel', await p.isVisible('#brushWheel') && (await panels()).length === 0)
  await p.keyboard.press('Escape'); await sleep(60)
  // the History dial
  await p.keyboard.down('Control'); await p.mouse.move(700, 450); await p.mouse.down({ button: 'right' })
  for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; await p.mouse.move(700 + Math.cos(a) * 70, 450 + Math.sin(a) * 70) }
  check('Ctrl + right-drag is still the History dial', !!(await p.$('#historyDial')) && (await panels()).length === 0)
  await p.keyboard.press('Escape'); await p.mouse.up({ button: 'right' }); await p.keyboard.up('Control'); await sleep(150)

  // ---- move it by its title; pin it; reload
  await p.mouse.move(...await mid('#tool-eraser')); await p.keyboard.press('Alt+q'); await sleep(80)
  const before = await rect('.xpanel')
  await p.mouse.move(before.x + 60, before.y + 14); await p.mouse.down()
  await p.mouse.move(before.x + 260, before.y + 214, { steps: 6 }); await p.mouse.up()
  const moved = await rect('.xpanel')
  check('dragging the title moves it', Math.abs(moved.x - before.x - 200) < 3 && Math.abs(moved.y - before.y - 200) < 3, `${before.x},${before.y} → ${moved.x},${moved.y}`)
  await p.click('.xpanel .xpin'); await sleep(60)
  check('the pin marks it pinned', await p.$eval('.xpanel', e => e.classList.contains('pinned')))
  await p.mouse.click(720, 880); await sleep(60)
  check('a pinned panel stays open after a click outside', (await panels()).join() === 'tool:eraser')
  await p.keyboard.press('Escape'); await sleep(60)
  check('…and after Esc', (await panels()).join() === 'tool:eraser')
  await shot('extend-2-pinned')
  await p.reload(); await p.waitForTimeout(900)
  const back = await rect('.xpanel')
  check('after a reload the pinned panel is back, where it was', (await panels()).join() === 'tool:eraser' && back && Math.abs(back.x - moved.x) < 2 && Math.abs(back.y - moved.y) < 2,
    back ? `${back.x},${back.y}` : 'missing')
  await p.mouse.move(...await mid('#tool-pen')); await p.keyboard.press('Alt+q'); await sleep(80)
  check('another panel opens beside a pinned one', (await panels()).sort().join() === 'tool:eraser,tool:pen')
  await p.keyboard.press('Escape'); await sleep(60)
  await p.click('.xpanel[data-key="tool:eraser"] .xclose'); await sleep(60)
  await p.reload(); await p.waitForTimeout(900)
  check('closing a pinned panel (×) unpins it: gone after a reload', (await panels()).length === 0)

  // ---- the Lite layout
  await p.evaluate(() => localStorage.setItem('drampt.layout', 'lite')); await p.reload(); await p.waitForTimeout(800)
  await p.mouse.move(...await mid('#tool-brush')); await p.keyboard.press('Alt+q'); await sleep(80)
  const lp = await rect('.xpanel'), lb = await rect('#tool-brush')
  check('Lite: Alt+Q over a tool opens its panel beside it', (await panels()).join() === 'tool:brush' && !overlap(lp, lb))
  await shot('extend-3-lite')
  await p.keyboard.press('Escape')
  await p.evaluate(() => localStorage.setItem('drampt.layout', 'full')); await p.reload(); await p.waitForTimeout(800)

  // ======== 3D ========
  await p.evaluate(() => drampt.set3D(true)); await p.waitForTimeout(1500)
  if (!(await p.evaluate(() => !!window.drampt3d))) { console.log('STOP  3D needs WebGL; the 3D checks did not run'); checks.push(false) }
  else {
    const id = await p.evaluate(() => { drampt3d.addPrimitive('box'); drampt3d.frame(); return drampt3d.selected()[0] }); await sleep(300)
    await p.evaluate(() => drampt3d.select([])); await sleep(60)
    const screenOf = id => p.evaluate(id => { const T = drampt3d.THREE, o = drampt3d.objects.get(id); const c = new T.Box3().setFromObject(o).getCenter(new T.Vector3()).project(drampt3d.camera()); const r = drampt3d.renderer.domElement.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height] }, id)
    const [x, y] = await screenOf(id)
    await p.mouse.click(x, y, { button: 'right' }); await sleep(120)
    check('3D: a right-click on a piece opens its panel', (await panels()).join() === 'piece', (await panels()).join())
    check('…and selects it; the panel is named after it', (await p.evaluate(() => drampt3d.selected().join())) === id && /Box/.test(await p.$eval('.xpanel .xtitle', e => e.textContent)))
    await shot('extend-4-3d-piece')
    await p.keyboard.press('Escape'); await sleep(60)
    const cam0 = await p.evaluate(() => drampt3d.camera().position.toArray())
    await p.mouse.move(x, y); await p.mouse.down({ button: 'right' }); await p.mouse.move(x + 120, y + 10, { steps: 8 }); await p.mouse.up({ button: 'right' }); await sleep(120)
    const cam1 = await p.evaluate(() => drampt3d.camera().position.toArray())
    check('3D: a right-drag still turns the view, and opens nothing', Math.hypot(...cam1.map((v, i) => v - cam0[i])) > 5 && (await panels()).length === 0)
    await p.mouse.move(...await mid('#tool3d-move')); await p.keyboard.press('Alt+q'); await sleep(80)
    check('3D: Alt+Q over a tool button opens that tool\'s panel', (await panels()).join() === '3d:tool:move')
    await p.keyboard.press('Escape')
    await p.evaluate(() => drampt3d.select([])); await sleep(60)
    await p.mouse.click(...await mid('#outliner li'), { button: 'right' }); await sleep(120)
    check('3D: right-click on an Outliner row opens the piece\'s panel and selects it', (await panels()).join() === 'piece' && (await p.evaluate(() => drampt3d.selected().join())) === id)
    await p.keyboard.press('Escape')
    await p.mouse.move(250, 200); await p.keyboard.press('Alt+q'); await sleep(80)
    check('3D: Alt+Q over the empty canvas opens the current tool\'s panel', /^3d:tool:/.test((await panels()).join()))
    await p.keyboard.press('Escape')

    // ---- batch 2: the piece panel. Hover previews, a click keeps (one undo step), Esc puts back.
    await p.evaluate(() => drampt3d.setTool('select')); await p.evaluate(() => drampt3d.select([])); await sleep(60)
    const [bx, by] = await screenOf(id)
    await p.mouse.click(bx, by, { button: 'right' }); await sleep(200)
    const labels = await p.$$eval('.xpanel .xlabel', els => els.map(e => e.textContent))
    check('piece panel: Colour, Finish, Mirror, Edit shape, Piece', ['Colour', 'Finish', 'Mirror', 'Edit shape', 'Piece'].every(l => labels.includes(l)), labels.join(', '))
    const thumbs = await p.$$eval('.xpanel .xcard img', imgs => imgs.filter(i => i.naturalWidth > 0).length)
    const cards = await p.$$eval('.xpanel .xcard', els => els.length)
    check('…each finish is a little sphere drawn in it', cards >= 7 && thumbs === cards, `${thumbs}/${cards}`)
    await shot('extend-7-piece-panel')
    const look = () => p.evaluate(id => { let m = null; drampt3d.objects.get(id).traverse(c => { if (!m && c.isMesh) m = [].concat(c.material)[0] }); const d = drampt3d.descs().find(x => x.id === id); return { rough: Math.round(m.roughness * 100) / 100, color: '#' + m.color.getHexString(), finish: d.material.finish, dcolor: d.material.color } }, id)
    const undos = () => p.evaluate(() => drampt3d.history().undo)
    const u0 = await undos(), l0 = await look()
    await p.hover('.xpanel .xcard[data-value="satin"]'); await sleep(150)
    const lh = await look()
    check('hovering Satin shows it on the piece', lh.rough === 0.35 && l0.rough === 0.95, `${l0.rough} → ${lh.rough}`)
    check('…and its line says what it is for', /Satin: a soft sheen/.test(await p.$eval('.xpanel .x-cards .xhelp', e => e.textContent)))
    await p.hover('.xpanel .xtitle'); await sleep(150)
    const ll = await look()
    check('leaving puts it back', ll.rough === 0.95 && ll.finish === 'cotton' && (await undos()) === u0)
    await p.hover('.xpanel .xcard[data-value="satin"]'); await sleep(100); await p.keyboard.press('Escape'); await sleep(150)
    check('Esc while trying one puts it back and closes the panel', (await look()).finish === 'cotton' && (await look()).rough === 0.95 && (await panels()).length === 0)
    await p.mouse.click(bx, by, { button: 'right' }); await sleep(200)
    await p.click('.xpanel .xcard[data-value="leather"]'); await sleep(150)
    check('a click keeps Leather, as one undo step', (await look()).finish === 'leather' && (await undos()) === u0 + 1)
    check('…and it shows as chosen', await p.$eval('.xpanel .xcard[data-value="leather"]', e => e.getAttribute('aria-pressed')) === 'true')
    await p.evaluate(() => drampt3d.undo()); await sleep(150)
    check('undo brings back Matte cotton', (await look()).finish === 'cotton')
    await p.hover('.xpanel .xswatch[data-value="#c0392b"]'); await sleep(120)
    check('hovering a colour shows it on the piece', (await look()).color === 'c0392b'.padStart(7, '#') || (await look()).color !== l0.color, (await look()).color)
    await p.hover('.xpanel .xtitle'); await sleep(120)
    check('…leaving puts the colour back', (await look()).color === l0.color && (await look()).dcolor === l0.dcolor)
    await p.click('.xpanel .xswatch[data-value="#c0392b"]'); await sleep(150)
    check('a click keeps the colour', (await look()).dcolor === '#c0392b', (await look()).dcolor)
    await p.click('.xpanel .xaxis.x'); await sleep(150)
    const mx = await p.evaluate(id => ({ m: drampt3d.descs().find(x => x.id === id).mirror, n: drampt3d.mirrorCentres(id).length }), id)
    check('Mirror X from the panel adds a live mirror image', mx.m?.x === true && mx.n === 1 && await p.$eval('.xpanel .xaxis.x', e => e.getAttribute('aria-pressed')) === 'true', JSON.stringify(mx))
    await p.click('.xpanel .xaxis.x'); await sleep(150)
    await p.evaluate(id => { const d = drampt3d.descs().find(x => x.id === id); d.position[1] = 80; drampt3d.rebuildAll(); drampt3d.commit() }, id); await sleep(150)
    await p.click('.xpanel button:text("Sit on the floor")'); await sleep(150)
    const low = await p.evaluate(id => { const T = drampt3d.THREE; return new T.Box3().setFromObject(drampt3d.objects.get(id)).min.y }, id)
    check('Sit on the floor rests it on the floor', Math.abs(low) < 0.6, `lowest point ${low.toFixed(2)} cm`)
    const n0 = await p.evaluate(() => drampt3d.descs().length)
    await p.click('.xpanel button:text("Duplicate")'); await sleep(200)
    check('Duplicate makes a copy', (await p.evaluate(() => drampt3d.descs().length)) === n0 + 1)
    const copy = await p.evaluate(() => drampt3d.selected()[0])
    await p.click('.xpanel button:text("Delete")'); await sleep(200)
    check('Delete removes it', (await p.evaluate(() => drampt3d.descs().length)) === n0 && !(await p.evaluate(c => drampt3d.descs().some(d => d.id === c), copy)))
    await p.keyboard.press('Escape')
    await p.mouse.click(bx, by, { button: 'right' }); await sleep(200)
    await p.click('#xedit-sculpt'); await sleep(250)
    const ed = await p.evaluate(() => ({ on: drampt3d.edit().active, tab: drampt3d.edit().tab }))
    check('Edit shape → Sculpt opens Edit mode on Sculpt, and the panel steps aside', ed.on && ed.tab === 'sculpt' && (await panels()).length === 0, JSON.stringify(ed))
    await p.evaluate(() => drampt3d.edit().leave()); await sleep(200)

    // a drawn form: Form previews on hover
    await p.evaluate(() => { drampt3d.select([]); drampt3d.setTool('draw'); drampt3d.draw().setKind('forms'); Object.assign(drampt3d.draw().options.sym, { x: false, y: false, z: false }) }); await sleep(150)
    const cv = await rect('#stage3d'), C = [cv.x + 260, cv.y + 220]
    await p.mouse.move(C[0] + 60, C[1]); await p.mouse.down()
    for (let i = 1; i <= 48; i++) await p.mouse.move(C[0] + 60 * Math.cos(i / 48 * 2 * Math.PI), C[1] + 60 * Math.sin(i / 48 * 2 * Math.PI), { steps: 2 })
    await p.mouse.up(); await sleep(400)
    const form = await p.evaluate(() => drampt3d.descs().find(d => d.drawn)?.id)
    if (!form) check('a drawn form for the Form row', false, 'no form drawn')
    else {
      await p.evaluate(f => { drampt3d.setTool('select'); drampt3d.select([f]) }, form); await sleep(150)
      await p.mouse.move(...C); await p.keyboard.press('Alt+q'); await sleep(200)
      const typ = () => p.evaluate(f => drampt3d.descs().find(d => d.id === f).type, form)
      const t0 = await typ(), fu = await undos()
      const other = t0 === 'extrude' ? 'revolve' : 'extrude'
      await p.hover(`.xpanel .x-seg button[data-value="${other}"]`); await sleep(250)
      check('a drawn form: hovering a Form shows it', (await typ()) === other, `${t0} → ${await typ()}`)
      check('…with its line', new RegExp(other, 'i').test(await p.$eval('.xpanel .x-seg .xhelp', e => e.textContent)))
      const pieceBox = await p.evaluate(f => { const T = drampt3d.THREE, b = new T.Box3().setFromObject(drampt3d.objects.get(f)), r = drampt3d.renderer.domElement.getBoundingClientRect(), v = new T.Vector3(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
        for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(drampt3d.camera()); const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
        return { x: x0, r: x1, y: y0, b: y1 } }, form)
      check('…and the panel sits beside the piece, not over it', !overlap(await rect('.xpanel'), pieceBox), JSON.stringify(pieceBox))
      await shot('extend-8-form-preview')
      await p.hover('.xpanel .xtitle'); await sleep(250)
      check('…leaving puts the form back', (await typ()) === t0 && (await undos()) === fu)
      await p.click(`.xpanel .x-seg button[data-value="${other}"]`); await sleep(250)
      check('…a click keeps it, one undo step', (await typ()) === other && (await undos()) === fu + 1)
      await p.keyboard.press('Escape')
    }

    // ---- batch 3: the Draw panel; lines with a flat or square cross-section, kept and exported
    await p.evaluate(() => { drampt3d.select([]); drampt3d.setTool('draw'); drampt3d.draw().setKind('ink'); Object.assign(drampt3d.draw().options.inkSym, { x: false, y: false, z: false }) }); await sleep(150)
    await p.mouse.move(...await mid('#tool3d-draw')); await p.keyboard.press('Alt+q'); await sleep(250)
    const dl = await p.$$eval('.xpanel .xlabel', els => els.map(e => e.textContent))
    check('Draw panel: every Ink option', (await panels()).join() === '3d:tool:draw' && ['Draw as', 'Cross-section', 'Width', 'Smoothing', 'Pressure', 'Join lines', 'Symmetry', 'Erase'].every(l => dl.includes(l)), dl.join(', '))
    check('…each cross-section drawn as a little lit line', (await p.$$eval('.xpanel .x-cards img', i => i.filter(x => x.naturalWidth > 0).length)) === 3)
    await shot('extend-9-draw-panel')
    await p.click('.xpanel .x-seg button[data-value="forms"]'); await sleep(200)
    const fl = await p.$$eval('.xpanel .xlabel', els => els.map(e => e.textContent))
    check('…and every Forms option', ['Outlines become', 'Tube', 'Panel', 'Show depth', 'Symmetry'].every(l => fl.includes(l)) && (await p.evaluate(() => drampt3d.draw().options.kind)) === 'forms', fl.join(', '))
    await p.click('.xpanel .x-seg button[data-value="ink"]'); await sleep(200)
    await p.$eval('.xpanel .x-range input', el => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }); await sleep(100)
    check('Width from the panel', (await p.evaluate(() => drampt3d.draw().options.ink)) === 2)
    await p.click('.xpanel .xcard[data-value="flat"]'); await sleep(100)
    check('Cross-section: Flat chosen', (await p.evaluate(() => drampt3d.draw().options.section)) === 'flat')
    await p.keyboard.press('Escape')
    const wave = async y0 => { const cv2 = await rect('#stage3d'); const x0 = cv2.x + 160; await p.mouse.move(x0, cv2.y + y0); await p.mouse.down(); for (let i = 1; i <= 30; i++) await p.mouse.move(x0 + i * 9, cv2.y + y0 + Math.sin(i / 5) * 30, { steps: 2 }); await p.mouse.up(); await sleep(350) }
    const lastInk = () => p.evaluate(() => drampt3d.descs().filter(d => d.type === 'ink').at(-1)?.id)
    // how thick and how wide a line's mesh is, across its flat side
    const across = id => p.evaluate(id => {
      const T = drampt3d.THREE, d = drampt3d.descs().find(x => x.id === id); let geo = null; drampt3d.objects.get(id).traverse(c => { if (!geo && c.isMesh) geo = c.geometry })
      const up = new T.Vector3(...(d.tube.up || [0, 0, 1])).normalize(), a = geo.attributes.position, v = new T.Vector3(); let lo = 1e9, hi = -1e9
      for (let i = 0; i < a.count; i++) { const k = v.fromBufferAttribute(a, i).dot(up); lo = Math.min(lo, k); hi = Math.max(hi, k) }
      return { profile: d.tube.profile || 'round', up: !!d.tube.up, thick: Math.round((hi - lo) * 100) / 100, wide: Math.round(Math.max(...d.tube.r) * 200) / 100, tris: geo.index.count / 3 }
    }, id)
    await wave(160)
    const flat = await lastInk(), fa = await across(flat)
    check('an Ink line drawn Flat is a strap: thin across its flat side', fa.profile === 'flat' && fa.up && fa.thick < 0.4 * fa.wide, JSON.stringify(fa))
    await p.evaluate(() => { drampt3d.draw().options.section = 'square' }); await wave(300)
    const sq = await lastInk(), sa = await across(sq)
    check('…drawn Square, as thick as it is wide (piping)', sa.profile === 'square' && sa.thick > 0.7 * sa.wide, JSON.stringify(sa))
    await p.evaluate(() => { drampt3d.draw().options.section = 'round' }); await wave(440)
    const rd = await lastInk(), ra = await across(rd)
    check('…drawn Round, a cord as before', ra.profile === 'round' && ra.thick > 0.85 * ra.wide, JSON.stringify(ra))
    await shot('extend-10-sections')
    // the piece panel changes a line's section, previewed
    await p.evaluate(id => { drampt3d.setTool('select'); drampt3d.select([id]) }, rd); await sleep(150)
    await p.mouse.move(...await mid('#outliner li.active')); await p.keyboard.press('Alt+q'); await sleep(250)
    await p.hover('.xpanel .xcard[data-value="flat"]'); await sleep(200)
    check('a line\'s panel: hovering Flat shows it flat', (await across(rd)).profile === 'flat')
    await p.hover('.xpanel .xtitle'); await sleep(200)
    check('…leaving puts it back round', (await across(rd)).profile === 'round')
    await p.keyboard.press('Escape')
    // kept after a reload
    await sleep(700); await p.reload(); await p.waitForTimeout(2200)
    const fb = await across(flat)
    check('after a reload the flat line is still a strap', fb.profile === 'flat' && fb.thick < 0.4 * fb.wide, JSON.stringify(fb))
    // exported with its section: only the strap left, then GLB, OBJ, STL each hold exactly its triangles
    await p.evaluate(f => { drampt3d.select(drampt3d.descs().filter(d => d.id !== f).map(d => d.id)); drampt3d.cut() }, flat); await sleep(300)
    const ex = await p.evaluate(async () => {
      const glb = new DataView(await (await drampt3d.exportFile('glb')).blob.arrayBuffer())
      const jl = glb.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb.buffer, 20, jl)))
      const prim = json.meshes.flatMap(m => m.primitives), glbTris = prim.reduce((n, pr) => n + json.accessors[pr.indices].count / 3, 0)
      const obj = await (await drampt3d.exportFile('obj')).blob.text(), objTris = (obj.match(/^f /gm) || []).length
      const stl = new DataView(await (await drampt3d.exportFile('stl')).blob.arrayBuffer()), stlTris = stl.getUint32(80, true)
      return { glbTris, objTris, stlTris }
    })
    check('GLB, OBJ and STL carry the flat section', ex.glbTris === fb.tris && ex.objTris === fb.tris && ex.stlTris === fb.tris, `${JSON.stringify(ex)} vs ${fb.tris}`)
    await p.evaluate(() => drampt.set3D(false)); await sleep(300)
  }
  check('no page errors (desktop)', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // ======== tablet: long-press ========
  {
    const c2 = await b.newContext({ ...devices['iPad (gen 7)'] })
    const t = await c2.newPage()
    const errs = []; t.on('pageerror', e => errs.push(e.message))
    await t.goto(URL); await t.waitForTimeout(300)
    await t.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await t.reload(); await t.waitForTimeout(800)
    const cdp = await c2.newCDPSession(t)
    const at = async sel => t.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel)
    const press = async ([x, y], ms) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(ms)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(120)
    }
    const tp = () => t.evaluate(() => [...document.querySelectorAll('.xpanel:not([hidden])')].map(e => e.dataset.key))
    const tool = () => t.evaluate(() => drampt.state.tool)
    await press(await at('#tool-eraser'), 80)
    check('tablet: a tap on a tool still picks it, no panel', (await tool()) === 'eraser' && (await tp()).length === 0)
    await press(await at('#tool-pen'), 700)
    check('tablet: a long-press on a tool opens its panel', (await tp()).join() === 'tool:pen', (await tp()).join())
    check('…without picking the tool', (await tool()) === 'eraser')
    await t.screenshot({ path: `${out}/extend-5-ipad.png` })
    await press([500, 600], 60)
    await press(await at('#tool-brush'), 700)
    check('tablet: a long-press on Brush is still the brush wheel', (await tp()).length === 0)
    check('no page errors (tablet)', errs.length === 0, errs.join(' | '))
    await c2.close()
  }

  // ======== phone: a sheet at the bottom ========
  {
    const c3 = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 })
    const t = await c3.newPage()
    await t.goto(URL); await t.waitForTimeout(300)
    await t.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await t.reload(); await t.waitForTimeout(800)
    const cdp = await c3.newCDPSession(t)
    const [x, y] = await t.evaluate(() => { const r = document.querySelector('#tool-eraser').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(700)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(150)
    const r = await t.evaluate(() => { const e = document.querySelector('.xpanel'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, r: b.right, b: b.bottom, sheet: e.classList.contains('sheet') } })
    const vw = await t.evaluate(() => innerWidth)
    check('phone: the panel is a sheet across the bottom', !!r && r.sheet && r.x <= 10 && r.r >= vw - 10, JSON.stringify(r))
    await t.screenshot({ path: `${out}/extend-6-phone.png` })
    await c3.close()
  }

  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
