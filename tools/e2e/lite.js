// The Lite layout (the default): floating pills, the bottom options bar, the rail and its
// cards, the toast, the step-back while drawing, Focus, the ⋯ and Copy menus, 3D in Lite,
// and switching to Full and back. Usage: node tools/e2e/lite.js <out folder>
const { chromium } = require('playwright')
const out = process.argv[2]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:47717' })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(300)
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('drampt.mode', '2d') }); await p.reload(); await p.waitForTimeout(600)
  const rect = sel => p.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right } }, sel)
  const shot = name => p.screenshot({ path: `${out}/${name}.png` })

  // ---- the default
  check('Lite is the default layout', await p.evaluate(() => document.body.classList.contains('lite')))
  const stage = await rect('#stage')
  check('the drawing fills the window', stage.w >= 1430 && stage.h >= 890, `${Math.round(stage.w)}×${Math.round(stage.h)}`)
  check('the top bar is replaced by two small pills', !(await p.isVisible('#topbar')) && await p.isVisible('.lpill.tl #mode2d') && await p.isVisible('.lpill.tr #send'))
  const opts = await rect('#options')
  check('the tool options are one bar along the bottom', opts.b > 870 && opts.b <= 900 && opts.h < 60, JSON.stringify(opts))
  check('…without the long hint (it\'s behind ⓘ)', !(await p.isVisible('#options .hint')) && await p.isVisible('#options .info'))
  check('the tools float in a column, Eyedropper, Hand and Zoom on their keys', await p.isVisible('#tool-brush') && !(await p.isVisible('#tool-hand')))
  check('the panels are hidden behind the rail', !(await p.isVisible('#panelLayers')) && await p.isVisible('#railPanel'))

  // ---- draw: everything steps back while the pen is down
  await p.click('#moreBtn'); await p.click('#more-new'); await p.waitForTimeout(200)
  check('⋯ → New sheet works, and its message shows as a toast', (await p.textContent('#toast')).includes('New sheet') && await p.isVisible('#toast'))
  await p.keyboard.press('b')
  const s = await rect('#stage')
  await p.mouse.move(s.x + 600, s.y + 300); await p.mouse.down()
  for (let i = 1; i <= 8; i++) await p.mouse.move(s.x + 600 + i * 25, s.y + 300 + i * 20)
  const fading = await p.evaluate(() => [document.body.classList.contains('drawing'), getComputedStyle(document.getElementById('tools')).opacity])
  await shot('lite-2-drawing')
  await p.mouse.up(); await p.waitForTimeout(300)
  check('while drawing, the tools step back', fading[0] && Number(fading[1]) < 0.5, JSON.stringify(fading))
  check('…and come back after', await p.evaluate(() => !document.body.classList.contains('drawing')))
  await p.mouse.move(s.x + 1000, s.y + 500)
  await shot('lite-1-2d')

  // ---- ⓘ, the zoom chip, the menus
  await p.click('#options .info'); await p.waitForTimeout(100)
  check('ⓘ shows the tool\'s hint', (await p.textContent('#toast')).includes('Shift-click'))
  check('the zoom chip shows the zoom', /\d+%/.test(await p.textContent('#zoomChip')))
  await p.click('#moreBtn'); await p.waitForTimeout(100)
  await shot('lite-3-menu')
  await p.click('#more-infinite'); await p.waitForTimeout(200)
  check('⋯ → Infinite canvas switches the canvas', (await p.evaluate(() => drampt.doc.mode)) === 'infinite')
  await p.click('#moreBtn'); await p.click('#more-sheet'); await p.waitForTimeout(100)
  await p.click('#moreBtn'); await p.click('#more-export'); await p.waitForTimeout(100)
  const em = await rect('#exportMenu')
  check('⋯ → Export… opens the export menu, on screen', em && em.b <= 900 && em.r <= 1440, JSON.stringify(em))
  await p.keyboard.press('Escape'); await p.mouse.click(s.x + 300, s.y + 600)
  await p.click('#copyMenuBtn'); await p.click('#lite-copy-svg'); await p.waitForTimeout(300)
  check('Copy ▾ → Copy SVG copies', (await p.evaluate(() => navigator.clipboard.readText())).startsWith('<svg'))

  // ---- the rail's cards
  await p.click('#railPanel'); await p.waitForTimeout(200)
  check('the rail opens Layers as a card', await p.isVisible('#layerList') && !(await p.isVisible('#colorPanel')))
  await p.waitForTimeout(400)
  await shot('lite-4-layers-card')
  await p.mouse.click(s.x + 300, s.y + 700); await p.waitForTimeout(100)
  check('a click outside closes it', !(await p.isVisible('#layerList')))
  await p.click('#railColor'); await p.waitForTimeout(100)
  check('…and Colour as a card', await p.isVisible('#colorPanel'))
  await p.keyboard.press('Escape')
  check('Esc closes a card', !(await p.isVisible('#colorPanel')))

  // ---- Focus
  await p.keyboard.press('Tab'); await p.waitForTimeout(100)
  check('Tab hides everything (Focus)', !(await p.isVisible('#tools')) && !(await p.isVisible('#options')) && await p.isVisible('.focuschip'))
  await shot('lite-5-focus')
  await p.keyboard.press('Tab')
  check('Tab brings it back', await p.isVisible('#tools'))

  // ---- 3D in Lite
  await p.click('#mode3d'); await p.waitForTimeout(1200)
  const o3 = await rect('#options')
  check('3D: its options sit in the bottom bar too', o3.b > 860, JSON.stringify(o3))
  const addBtn = await rect('#add3d')
  await p.click('#add3d'); await p.waitForTimeout(200)
  const m3 = await rect('#menu3d')
  check('3D: ＋ Add opens upward, on screen', m3 && m3.y >= 0 && m3.b <= addBtn.y, JSON.stringify(m3))
  await p.click('#add-dressform'); await p.waitForTimeout(300)
  await p.click('#railPanel'); await p.waitForTimeout(200)
  check('3D: the rail opens Outliner and Properties', await p.isVisible('#outliner') && await p.isVisible('#properties'))
  await p.waitForTimeout(300)
  await shot('lite-6-3d')
  await p.click('#railPanel')
  await p.keyboard.press('Tab'); await p.waitForTimeout(300)
  check('3D: Tab still opens Edit mode, and Properties open with it', await p.evaluate(() => drampt3d.edit().active) && await p.isVisible('#properties'))
  await p.waitForTimeout(300)
  await shot('lite-7-3d-edit')
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(100)
  await p.keyboard.press('Shift+Tab')
  check('3D: Shift+Tab is Focus', !(await p.isVisible('#tools')))
  await p.keyboard.press('Shift+Tab')
  await p.click('#mode2d'); await p.waitForTimeout(300)

  // ---- Full and back
  await p.click('#moreBtn'); await p.click('#more-full'); await p.waitForTimeout(300)
  check('⋯ → Full layout brings back the Photoshop-style frame', await p.isVisible('#topbar') && await p.isVisible('#panelLayers') && await p.isVisible('#topbar #send'))
  await p.reload(); await p.waitForTimeout(600)
  check('Full is remembered', await p.isVisible('#topbar #layoutBtn'))
  await p.click('#layoutBtn'); await p.waitForTimeout(200)
  check('the Lite button switches back', await p.evaluate(() => document.body.classList.contains('lite')))

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = results.filter(r => !r).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
