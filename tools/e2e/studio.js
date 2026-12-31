const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:47717' });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) });
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(500);
  const S = async () => p.evaluate(() => drampt.project.layers.filter(l => l.data.content).map(l => `${l.name}:${l.children.length}`).join(' '));
  let box = await (await p.$('#stage')).boundingBox();
  // sheet -> page coordinates
  const toPage = async (x, y) => (box = await (await p.$('#stage')).boundingBox(), p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]));
  const drag = async (pts, opts = {}) => {
    const [x0, y0] = await toPage(...pts[0]); await p.mouse.move(box.x + x0, box.y + y0); await p.mouse.down();
    for (const pt of pts.slice(1)) { const [x, y] = await toPage(...pt); await p.mouse.move(box.x + x, box.y + y, { steps: opts.steps || 6 }); }
    await p.mouse.up();
  };
  const click = async (x, y) => { const [vx, vy] = await toPage(x, y); await p.mouse.click(box.x + vx, box.y + vy) };

  // 1. brush with butterfly symmetry
  await p.keyboard.press('b'); await p.click('#opt-symmetry');
  await drag([[450, 300], [380, 600], [330, 900], [300, 1300]]);
  console.log('after brush+sym:', await S());
  // 2. pen: corner, curve, close
  await p.keyboard.press('p');
  await click(500, 250);
  { const [x, y] = await toPage(420, 500); const [x2, y2] = await toPage(380, 560);
    await p.mouse.move(box.x + x, box.y + y); await p.mouse.down(); await p.mouse.move(box.x + x2, box.y + y2, { steps: 4 }); await p.mouse.up(); }
  await click(520, 700);
  await click(500, 250); // close
  console.log('after pen close:', await S());
  // open pen path finished with Enter
  await click(150, 1450); await click(1050, 1450); await p.keyboard.press('Enter');
  console.log('after open pen:', await S());
  // 3. direct select: drag the pen anchor at (520,700) and check the twin followed
  await p.keyboard.press('a');
  await drag([[520, 700], [560, 760]], { steps: 3 });
  const twinCheck = await p.evaluate(() => {
    const items = drampt.project.layers.filter(l => l.data.content)[0].children.filter(i => i.data.kind === 'pen' && i.closed);
    return items.map(i => i.segments.map(s => `${Math.round(s.point.x)},${Math.round(s.point.y)}`).join(' '));
  });
  console.log('closed pen pair (original, mirror):', twinCheck);
  await p.screenshot({ path: out + '/ed-1.png' });
  // 4. eraser area across the open pen line, with symmetry
  await p.keyboard.press('e');
  await drag([[300, 1400], [300, 1500]]);
  console.log('after eraser:', await S(), await p.evaluate(() => drampt.project.layers.filter(l => l.data.content)[0].children.filter(i => i.data.kind === 'pen' && !i.closed).length + ' open pieces'));
  // 5. layers: new layer, draw, hide
  await p.click('#layerButtons button[title="New layer"]');
  await p.keyboard.press('b'); await p.click('#opt-symmetry'); // symmetry off
  await drag([[200, 200], [260, 240], [320, 200]]);
  console.log('after layer 2:', await S());
  // 6. paste SVG
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect x="10" y="10" width="180" height="100" fill="none" stroke="#c0392b" stroke-width="4"/></svg>'); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })) });
  await p.waitForTimeout(300); console.log('after svg paste:', await S(), '|', await p.textContent('#status'));
  // 7. move the pasted svg with V
  await p.keyboard.press('v'); await drag([[600 - 90, 800 - 50], [700, 300]]);
  // 8. undo / redo
  const before = await S(); await p.keyboard.press('Control+z'); const u = await S(); await p.keyboard.press('Control+Shift+z'); const r = await S();
  console.log('undo/redo:', before === r, u);
  // 9. eyedropper + colour
  await p.keyboard.press('i'); await click(305, 1300);
  console.log('eyedropper colour:', await p.evaluate(() => drampt.state.color));
  // 10. zoom shortcuts
  await p.keyboard.press('Control+1'); const z1 = await p.textContent('#zoomLabel'); await p.keyboard.press('Control+0'); console.log('zoom:', z1, await p.textContent('#zoomLabel'));
  await p.screenshot({ path: out + '/ed-2.png' });
  // 11. copy + send
  await p.click('#copyPng'); await p.waitForTimeout(300); console.log('copy:', await p.textContent('#status'));
  await p.fill('#note', 'Phase 1 test'); await p.click('#send'); await p.waitForTimeout(1200); console.log('send:', await p.textContent('#status'));
  // 12. reload restores
  await p.reload(); await p.waitForTimeout(600); console.log('after reload:', await S(), '|', await p.textContent('#status'));
  console.log('errors:', errors);
  await b.close();
})();
