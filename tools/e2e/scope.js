const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 880 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem('drampt.layout', 'full') } catch (_) { /* fine */ } })   // these tests use the Full layout
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:47717' });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:47717/'); await p.waitForTimeout(500);
  let box = await (await p.$('#stage')).boundingBox();
  const toPage = async (x, y) => (box = await (await p.$('#stage')).boundingBox(), p.evaluate(([x, y]) => { const v = drampt.project.view.projectToView(new paper.Point(x, y)); return [v.x, v.y] }, [x, y]));
  const drag = async (pts, steps = 6) => { const [x0, y0] = await toPage(...pts[0]); await p.mouse.move(box.x + x0, box.y + y0); await p.mouse.down();
    for (const pt of pts.slice(1)) { const [x, y] = await toPage(...pt); await p.mouse.move(box.x + x, box.y + y, { steps }); } await p.mouse.up(); };
  // Infinite mode, draw two garments far apart
  await p.click('#modeInfinite'); await p.keyboard.press('Control+-'); await p.keyboard.press('Control+-');
  await p.keyboard.press('b'); await p.click('#opt-symmetry');
  await drag([[520, 150], [450, 500], [420, 900], [400, 1300]]);
  await drag([[560, 160], [520, 260], [600, 330]]);
  await p.click('#opt-symmetry');
  await drag([[1700, 200], [1650, 700], [1900, 900], [2100, 400], [1700, 200]]);
  await p.keyboard.press('Control+0'); await p.waitForTimeout(200);
  console.log('infinite area:', JSON.stringify(await p.evaluate(() => drampt.exportArea())), await p.textContent('#sizeLabel'));
  await p.screenshot({ path: out + '/ui-infinite.png' });
  // Scope the first garment
  await p.keyboard.press('s');
  await drag([[380, 120], [960, 1330]], 10);
  await p.waitForTimeout(200);
  console.log('scope:', JSON.stringify(await p.evaluate(() => drampt.doc.scope)), '|', await p.textContent('#status'));
  await p.screenshot({ path: out + '/ui-scope.png' });
  // Ctrl+Shift+C copies SVG of the scope only
  await p.keyboard.press('Control+Shift+c'); await p.waitForTimeout(300);
  const svg = await p.evaluate(() => navigator.clipboard.readText());
  console.log('ctrl+shift+c:', await p.textContent('#status'), '| viewBox', (svg.match(/viewBox="[^"]+"/) || [])[0], '| paths', (svg.match(/<path/g) || []).length);
  await p.keyboard.press('Control+c'); await p.waitForTimeout(2500); console.log('ctrl+c:', await p.textContent('#status'));
  // Send the scope
  await p.fill('#note', 'Scope test'); await p.click('#send'); await p.waitForTimeout(1500); console.log('send:', await p.textContent('#status'));
  // Back to sheet mode, undo restores the scope state correctly
  await p.keyboard.press('Control+z'); console.log('after undo scope:', JSON.stringify(await p.evaluate(() => drampt.doc.scope)));
  await p.keyboard.press('Control+Shift+z');
  await p.screenshot({ path: out + '/ui-scope-tool.png', clip: { x: 0, y: 0, width: 1400, height: 120 } });
  console.log('errors:', errors); await b.close();
})();
