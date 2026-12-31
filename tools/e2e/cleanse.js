// 0.12.0 Cleanse (Ctrl/Cmd+E): wipes everything drawn and keeps the layers; the sweep, and Esc
// during it; one undo; the backup after a reload; locked layers; reduced motion; typing; 3D (the
// pieces go, the set, lights and cameras stay). 3D needs WebGL: without it that part stops and
// says so (it never fakes a pass).
// Usage: node tools/e2e/cleanse.js <out folder>   (drampt server running on 47717)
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
  const r = await p.$eval('#stage', el => { const b = el.getBoundingClientRect(); return [b.x, b.y] })
  const stroke = async (x, y) => { await p.mouse.move(r[0] + x, r[1] + y); await p.mouse.down(); for (let i = 1; i < 24; i++) await p.mouse.move(r[0] + x + i * 14, r[1] + y + Math.sin(i / 4) * 40); await p.mouse.up() }
  // the sheet: two layers with strokes (one with a layer shadow), a group, a locked layer
  const layers = () => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => `${l.name}:${l.children.filter(c => c.data?.content).length || ''}`).join())
  const drawn = () => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).flatMap(l => l.data.layerGroup ? l.children : [l]).reduce((n, l) => n + l.children.length, 0))
  await p.keyboard.press('b')
  await stroke(500, 250); await stroke(500, 380)
  await p.click('#railPanel'); await p.click('#layerNew'); await p.keyboard.press('Escape')
  await stroke(500, 520)
  await p.evaluate(() => { drampt.layer().data.layerFx = [drampt.fx.effect('shadow')]; drampt.commit() })
  const before = { layers: await layers(), drawn: await drawn(), svg: await p.evaluate(() => drampt.toSvg()) }

  // ---- the sweep, and Esc during it
  const prevented = await p.evaluate(() => { const ev = new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true, cancelable: true }); document.dispatchEvent(ev); return ev.defaultPrevented })
  await sleep(120)
  const mid = await p.evaluate(() => drampt.project.layers.find(l => l.name === '__overlay').children.length)
  await p.keyboard.press('Escape'); await sleep(500)
  check('Ctrl+E starts the sweep (the browser\'s own Ctrl+E is held back)', prevented && mid > 0, `${mid} sweep marks`)
  check('Esc during the sweep stops it: nothing is wiped', (await drawn()) === before.drawn)

  // ---- the wipe
  await p.keyboard.press('Control+e'); await sleep(200)
  await shot('cleanse-1-sweep')
  await sleep(600)
  check('Cleanse wipes everything drawn', (await drawn()) === 0, await p.textContent('#toast'))
  check('…and keeps the layers, their names and their styles', (await layers()) === before.layers && await p.evaluate(() => !!drampt.layer().data.layerFx))
  await shot('cleanse-2-clean')
  await p.keyboard.press('Control+z'); await sleep(200)
  check('one undo brings everything back exactly', (await drawn()) === before.drawn && (await p.evaluate(() => drampt.toSvg())) === before.svg)

  // ---- the backup survives a reload
  await p.keyboard.press('Control+e'); await sleep(800)
  await p.reload(); await p.waitForTimeout(800)
  check('after a reload the sheet stays clean (undo is gone)…', (await drawn()) === 0)
  await p.click('#moreBtn')
  const offered = await p.isVisible('#more-bring-back')
  await p.click('#more-bring-back'); await sleep(200)
  check('…and ⋯ → Bring back the cleansed sheet restores it', offered && (await drawn()) === before.drawn)

  // ---- locked layers, reduced motion, typing
  await p.click('#railPanel'); await p.click('#layerList li:last-child .lock'); await p.keyboard.press('Escape')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.keyboard.press('Control+e'); await sleep(50)
  const lockedKept = await p.evaluate(() => drampt.project.layers.filter(l => l.data.content && l.locked).reduce((n, l) => n + l.children.length, 0))
  check('with reduced motion it wipes at once, no sweep', (await drawn()) === lockedKept && lockedKept > 0)
  check('…and a locked layer is kept (the message says so)', (await p.textContent('#toast')).includes('Locked layers were kept'))
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.keyboard.press('Control+z')
  const n = await drawn()
  await p.click('#note'); await p.keyboard.press('Control+e'); await sleep(600)
  check('typing in the note, Ctrl+E is left alone', (await drawn()) === n)
  await p.keyboard.press('Escape')

  // ---- 3D: the pieces go; the set, lights and cameras stay
  await p.click('#mode3d'); await p.waitForTimeout(1500)
  const gl = await p.evaluate(() => !!window.drampt3d)
  if (!gl) { check('3D studio available (needs WebGL)', false, 'no WebGL here: the 3D part did not run'); }
  else {
    await p.evaluate(() => { drampt3d.addDressForm(); drampt3d.addPrimitive('box'); drampt3d.addCamera(); drampt3d.addLight('point') })
    await p.evaluate(() => drampt3d.select([])); await p.click('#railPanel').catch(() => {})
    await p.selectOption('#prop-set', 'cove').catch(() => {}); await p.waitForTimeout(400); await p.keyboard.press('Escape')
    const kinds = () => p.evaluate(() => drampt3d.descs().map(d => d.type).sort().join())
    const before3 = await kinds()
    await p.keyboard.press('Control+e'); await sleep(250)
    await shot('cleanse-3-3d-sweep')
    await sleep(500)
    const after3 = await kinds()
    check('3D: Cleanse removes the pieces and keeps the lights and cameras', !/dressform|box|primitive/.test(after3) && after3.includes('camera') && after3.includes('light') && /dressform|box|primitive/.test(before3), `${before3} → ${after3}`)
    check('3D: the set stays', await p.evaluate(() => drampt3d.settings().set) === 'cove' || await p.evaluate(() => JSON.stringify(drampt3d.settings()).includes('cove')))
    await p.keyboard.press('Control+z'); await sleep(300)
    check('3D: one undo brings the pieces back', (await kinds()) === before3)
    await p.click('#mode2d'); await p.waitForTimeout(300)
  }

  check('no page errors', errors.length === 0, errors.join(' | '))
  await b.close()
  const failed = checks.filter(c => !c).length
  console.log(`\n${checks.length - failed}/${checks.length} passed`)
  process.exit(failed ? 1 : 0)
})()
