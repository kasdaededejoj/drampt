const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 620, height: 820 } }); await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(600);
  await p.click('#newSheet');
  await p.keyboard.press('b'); await p.fill('#opt-size', '24'); await p.dispatchEvent('#opt-size', 'input');
  await p.keyboard.press('Control+=');
  // a stylus stroke: pressure ramps up then down
  await p.evaluate(() => {
    const c = document.getElementById('stage'), r = c.getBoundingClientRect();
    const ev = (type, i, n) => new PointerEvent(type, { pointerId: 7, pointerType: 'pen', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: r.left + 120 + i * 3, clientY: r.top + 150 + Math.sin(i / 18) * 60 + i * 2.2, pressure: Math.sin(Math.PI * i / n) * 0.95 + 0.05, bubbles: true });
    const n = 110; c.dispatchEvent(ev('pointerdown', 0, n));
    for (let i = 1; i < n; i++) c.dispatchEvent(ev('pointermove', i, n));
    c.dispatchEvent(ev('pointerup', n, n));
  });
  await p.keyboard.press('Control+='); await p.keyboard.press('Control+=');
  await p.screenshot({ path: process.argv[2] + '/narrow.png' });
  await p.click('#togglePanels'); await p.waitForTimeout(200); await p.screenshot({ path: process.argv[2] + '/narrow-panels.png' });
  console.log('errors', errors, await p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => l.children.length)));
  await b.close();
})();
