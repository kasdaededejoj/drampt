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
