// drampt The Turn (Shift+T): copies a design onto new layers and turns each copy around a pivot,
// one step further each time, for layered rosettes, spirals and prints. Each copy can fade, scale,
// shift its colours and blend; with Mirror every other copy it becomes a kaleidoscope.
//
// What turns: the strokes picked with Move, else what's on the active layer inside the scope,
// else the whole layer. The copies are layers (Turn 1, Turn 2…) in a group, "Turn of <layer>",
// just above the original. The group carries the settings (data.turn). Clip to scope cuts the
// copies at the scope's frame.
//
// Live (the default): the copies stay tied to the original. Whenever the original changes, they
// are made again (after each change, like a stroke ending). Live copies are locked, left out of
// undo snapshots and the autosave, and made again on restore, like effect parts (fx.js).
// Detach makes them ordinary layers.
//
// ctx (from app.js): { paper, fx, nextUid, findByUid, overlay, view, ACCENT, say, commit, refresh,
//   renderOptions, fitView, editableLayer, selection(), scope(), groupOf(layer), contentLayers(),
//   above(layer): the top-level row a new group goes above }

export function createTurn(ctx) {
  const { paper, fx } = ctx
  const isTurn = l => !!(l && l.data && l.data.turn)
  let mode = null        // { group, spec, overlay, created } while Turn mode is on

  // ---- the copies ----------------------------------------------------------------------------
  function sourceItems(spec) {
    const layer = ctx.findByUid(spec.source)
    if (!layer || !(layer instanceof paper.Layer)) return []
    const scope = spec.scope && new paper.Rectangle(spec.scope.x, spec.scope.y, spec.scope.w, spec.scope.h)
    return layer.children.filter(it => spec.picked ? spec.picked.includes(it.data?.uid) : scope ? it.bounds.intersects(scope) : true)
  }

  function shiftHue(item, deg) {
    if (!deg) return
    const turnColor = c => { if (!c || c.gradient) return c; const k = c.clone(); k.hue = (k.hue + deg + 720) % 360; return k }
    const visit = it => {
      if (fx.isFx(it) && it.data.ink) it.data.ink = turnColor(new paper.Color(it.data.ink)).toCSS(true)
      if (it instanceof paper.PathItem) { it.fillColor = turnColor(it.fillColor); it.strokeColor = turnColor(it.strokeColor) }
      if (it.children) for (const c of it.children) if (!fx.partKind(c)) visit(c)
    }
    visit(item)
  }

  // A fresh copy of one item: new ids, no mirror-pair link.
  function copyOf(item) {
    const c = item.clone({ insert: false })
    for (const it of [c, ...(c.getItems ? c.getItems({ match: x => x.data?.uid }) : [])]) {
      if (!it.data?.uid) continue
      const { twin: _t, ...rest } = it.data
      it.data = { ...rest, uid: ctx.nextUid() }
    }
    c.bounds.selected = false; c.selected = false
    return c
  }

  // Copy n: turned n steps around the pivot (or, with Mirror, every other copy reflected across
  // the line halfway between it and its neighbours), scaled, its colours shifted.
  function place(c, spec, n) {
    const pivot = new paper.Point(spec.pivot)
    if (spec.mirror && n % 2) {
      const half = spec.angle * n / 2
      c.rotate(-half, pivot); c.scale(1, -1, pivot); c.rotate(half, pivot)
    } else c.rotate(spec.angle * n, pivot)
    const s = Math.pow(spec.scale / 100, n)
    if (Math.abs(s - 1) > 1e-6) c.scale(s, pivot)
    shiftHue(c, spec.hue * n)
    for (const g of [c, ...(c.getItems ? c.getItems({ match: fx.isFx }) : [])]) if (fx.isFx(g)) fx.refresh(g, { draft: !!mode })   // the light stays where it was
  }

  function build(group, opts = {}) {
    const spec = group.data.turn
    const items = sourceItems(spec)
    const rows = group.children.filter(l => l.data?.turnCopy)
    for (let n = 1; n <= spec.copies; n++) {
      let L = rows.find(l => l.data.turnCopy === n)
      if (!L) {
        L = new paper.Layer({ name: `Turn ${n}`, insert: false })
        L.data = { content: true, uid: ctx.nextUid(), turnCopy: n }
        group.addChild(L)
      }
      L.removeChildren()
      if (spec.clip && spec.scope) {
        const r = new paper.Path.Rectangle({ rectangle: [spec.scope.x, spec.scope.y, spec.scope.w, spec.scope.h], insert: false })
        L.addChild(r); L.clipped = true
      } else L.clipped = false
      for (const it of items) { const c = copyOf(it); place(c, spec, n); L.addChild(c) }
      L.opacity = Math.max(0.04, 1 - (spec.fade / 100) * n)
      L.blendMode = spec.blend
      L.locked = !!spec.live
    }
    for (const L of rows) if (L.data.turnCopy > spec.copies) L.remove()
    // keep the copies in order, Turn 1 at the bottom
    const sorted = group.children.filter(l => l.data?.turnCopy).sort((a, b) => a.data.turnCopy - b.data.turnCopy)
    sorted.forEach((L, i) => { if (group.children[i] !== L) group.insertChild(i, L) })
    group._turnSig = signature(spec)
    if (!opts.quiet) ctx.refresh?.()
  }

  // What the original looks like now (a Live turn is made again when this changes).
  function signature(spec) {
    const text = sourceItems(spec).map(it => it.exportJSON({ precision: 2 })).join('|')
    let h = 2166136261
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
    return `${h >>> 0}:${text.length}`
  }

  const groups = () => ctx.contentLayers().filter(isTurn)

  // After every change: Live turns whose original changed are made again.
  function update() {
    for (const g of groups()) {
      if (!g.data.turn.live || (mode && mode.group === g)) continue
      if (!ctx.findByUid(g.data.turn.source)) continue
      if (g._turnSig !== signature(g.data.turn)) build(g, { quiet: true })
    }
  }

  // Undo snapshots and the autosave hold Live turns' settings and layers, not their copies.
  function withoutLiveCopies(fn) {
    const saved = []
    for (const g of groups()) {
      if (!g.data.turn.live) continue
      for (const L of g.children) if (L.data?.turnCopy && L.children.length) { saved.push([L, L.children.slice(), L.clipped]); L.removeChildren() }
    }
    try { return fn() } finally { for (const [L, kids, clipped] of saved) { L.addChildren(kids); L.clipped = clipped } }
  }
  function rebuildAll() { for (const g of groups()) if (g.data.turn.live) build(g, { quiet: true }) }

  function detach(group) {
    if (!isTurn(group)) return
    for (const L of group.children) if (L.data?.turnCopy) { L.locked = false; delete L.data.turnCopy }
    delete group.data.turn
    ctx.commit()
    ctx.say(`${group.name}: the copies are ordinary layers now.`)
  }

  // ---- Turn mode --------------------------------------------------------------------------------
  function start() {
    if (mode) return
    const picked = ctx.selection().filter(it => it.data?.uid)
    const layer = picked.length ? picked[0].layer : ctx.editableLayer()
    if (!layer) return
    const scope = ctx.scope()
    const spec = { source: layer.data.uid, picked: picked.length ? picked.map(it => it.data.uid) : null, scope: picked.length ? null : scope,
      pivot: null, angle: 45, copies: 1, fade: 0, scale: 100, hue: 0, blend: 'normal', clip: !!scope && !picked.length, live: true, mirror: false }
    const items = sourceItems(spec)
    if (!items.length) { ctx.say(scope ? 'Nothing on this layer inside the scope to turn.' : 'Nothing on this layer to turn.'); return }
    let b = null; for (const it of items) b = b ? b.unite(it.bounds) : it.bounds.clone()
    const c = scope && !picked.length ? new paper.Rectangle(scope.x, scope.y, scope.w, scope.h).center : b.center
    spec.pivot = [Math.round(c.x * 100) / 100, Math.round(c.y * 100) / 100]
    const group = new paper.Layer({ name: `Turn of ${layer.name}`, insert: false })
    group.data = { content: true, layerGroup: true, uid: ctx.nextUid(), turn: spec }
    group.insertAbove(ctx.above(layer))
    ctx.overlay.bringToFront()
    mode = { group, spec }
    build(group, { quiet: true })
    if (spec.scope) ctx.fitView()
    draw()
    ctx.renderOptions(); ctx.refresh?.()
    ctx.say('The Turn: drag anywhere to turn the copy around the pivot (Shift: 15° steps), drag the pivot to move it. Enter applies, Esc cancels.')
  }

  function apply() {
    if (!mode) return
    const { group } = mode
    mode.marks?.remove(); mode = null
    build(group, { quiet: true })                 // (copies made in drafts get their grain now)
    ctx.commit(); ctx.renderOptions()
    ctx.say(`${group.name}: ${group.data.turn.copies} ${group.data.turn.copies === 1 ? 'copy' : 'copies'}${group.data.turn.live ? ', Live: they follow the original' : ''}. Ctrl/Cmd+Z undoes it.`)
  }

  function cancel() {
    if (!mode) return
    mode.marks?.remove(); mode.group.remove(); mode = null
    ctx.renderOptions(); ctx.refresh?.()
    ctx.say('The Turn cancelled.')
  }

  // Changing a setting: the copies follow at once.
  function set(changes) {
    if (!mode) return
    Object.assign(mode.spec, changes)
    build(mode.group, { quiet: true }); draw()
  }

  // The pivot, a dial with 15° ticks, the turn so far as an arc, and the angle.
  function draw() {
    mode.marks?.remove()
    const z = ctx.view.zoom, p = new paper.Point(mode.spec.pivot), R = 110 / z
    const kids = []
    const line = (from, to, w = 1, color = ctx.ACCENT) => new paper.Path.Line({ from, to, strokeColor: color, strokeWidth: w, strokeScaling: false, insert: false })
    kids.push(new paper.Path.Circle({ center: p, radius: R, strokeColor: new paper.Color(0.23, 0.55, 0.96, 0.55), strokeWidth: 1, strokeScaling: false, insert: false }))
    for (let i = 0; i < 24; i++) {
      const a = (i * 15 - 90) * Math.PI / 180, d = new paper.Point(Math.cos(a), Math.sin(a))
      kids.push(line(p.add(d.multiply(R - (i % 2 ? 5 : 10) / z)), p.add(d.multiply(R)), i % 2 ? 1 : 1.5))
    }
    const a0 = -90, a1 = -90 + mode.spec.angle
    if (Math.abs(mode.spec.angle) > 0.5) {
      const at = deg => p.add(new paper.Point(Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)).multiply(R + 14 / z))
      kids.push(new paper.Path.Arc({ from: at(a0), through: at((a0 + a1) / 2), to: at(a1), strokeColor: ctx.ACCENT, strokeWidth: 2.5, strokeScaling: false, insert: false }))
    }
    kids.push(new paper.Path.Circle({ center: p, radius: 6 / z, fillColor: 'white', strokeColor: ctx.ACCENT, strokeWidth: 2, strokeScaling: false, insert: false }))
    kids.push(line(p.subtract([12 / z, 0]), p.add([12 / z, 0])), line(p.subtract([0, 12 / z]), p.add([0, 12 / z])))
    const la = (a1 + 15) * Math.PI / 180
    const at = p.add(new paper.Point(Math.cos(la), Math.sin(la)).multiply(R + 38 / z))
    const label = new paper.PointText({ point: at.add([0, 4.5 / z]), content: `${round(mode.spec.angle)}°`, fillColor: 'white', fontSize: 13 / z,
      fontWeight: 'bold', fontFamily: 'system-ui, sans-serif', justification: 'center', insert: false })
    const box = new paper.Path.Rectangle({ rectangle: label.bounds.expand(12 / z, 6 / z), radius: 11 / z, fillColor: new paper.Color(0.08, 0.08, 0.08, 0.9), insert: false })
    kids.push(box, label)
    mode.marks = new paper.Group({ children: kids, insert: false })
    ctx.overlay.addChild(mode.marks)
  }
  const round = v => Math.round(v * 10) / 10

  // The pointer while Turn mode is on: drag the pivot, or anywhere else to turn.
  const tool = (() => {
    let grab = null
    const nearPivot = pt => pt.getDistance(new paper.Point(mode.spec.pivot)) < 12 / ctx.view.zoom
    return {
      down(e) {
        const pv = new paper.Point(mode.spec.pivot)
        grab = nearPivot(e.point) ? { pivot: true } : { from: e.point.subtract(pv).angle, angle: mode.spec.angle }
      },
      move(e) { ctx.stage.style.cursor = nearPivot(e.point) ? 'move' : 'grab' },
      drag(e) {
        if (!grab) return
        if (grab.pivot) {
          let pt = e.point
          const s = mode.spec.scope && new paper.Rectangle(mode.spec.scope.x, mode.spec.scope.y, mode.spec.scope.w, mode.spec.scope.h)
          if (s && pt.getDistance(s.center) < 10 / ctx.view.zoom) pt = s.center      // snaps to the scope's centre
          set({ pivot: [round(pt.x), round(pt.y)] })
        } else {
          let a = grab.angle + (e.point.subtract(new paper.Point(mode.spec.pivot)).angle - grab.from)
          a = ((a + 540) % 360) - 180
          if (e.shift) a = Math.round(a / 15) * 15
          set({ angle: round(a) })
        }
        readout()
      },
      up() { grab = null; ctx.renderOptions() },
    }
  })()

  function keydown(ev) {
    if (!mode) return false
    if (ev.key === 'Enter') { ev.preventDefault(); apply(); return true }
    if (ev.key === 'Escape') { ev.preventDefault(); cancel(); return true }
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault()
      const step = (ev.shiftKey ? 15 : 1) * (ev.key === 'ArrowRight' ? 1 : -1)
      set({ angle: round(((mode.spec.angle + step + 540) % 360) - 180) }); ctx.renderOptions()
      return true
    }
    // Space (pan) and Z (zoom) still work; other keys wait while turning
    return !((ev.key === ' ' || ev.key.toLowerCase() === 'z') && !ev.ctrlKey && !ev.metaKey)
  }

  // ---- the Turn bar (the options bar while turning) ---------------------------------------------
  function readout() { const el = document.getElementById('turn-angle'); if (el && document.activeElement !== el) el.value = mode.spec.angle }

  function renderBar(bar) {
    const s = mode.spec
    const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
    add('<span class="toolname">The Turn</span>')
    const num = (label, id, value, min, max, unit, onChange, step = 1) => {
      const el = add(`<label for="${id}">${label} <input type="number" class="num" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}">${unit ? `<span class="unit">${unit}</span>` : ''}</label>`)
      const input = el.querySelector('input')
      input.addEventListener('change', () => { const v = Math.max(min, Math.min(max, Number(input.value) || 0)); onChange(v); ctx.renderOptions() })
      input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { input.blur(); ev.stopPropagation() } })
    }
    const slider = (label, id, value, min, max, unit, onInput) => {
      const el = add(`<label for="${id}">${label} <input type="range" id="${id}" min="${min}" max="${max}" value="${value}"><span class="val">${value}${unit}</span></label>`)
      const input = el.querySelector('input'), val = el.querySelector('.val')
      input.addEventListener('input', () => { onInput(Number(input.value)); val.textContent = `${input.value}${unit}` })
    }
    const toggle = (id, label, on, title, fn) => add(`<button id="${id}" class="text" aria-pressed="${on}" title="${title}">${label}</button>`).addEventListener('click', () => { fn(); ctx.renderOptions() })
    num('Angle', 'turn-angle', s.angle, -180, 180, '°', v => set({ angle: v }), 0.5)
    num('Copies', 'turn-copies', s.copies, 1, 24, '', v => set({ copies: Math.round(v) }))
    add('<button id="turn-full" class="text" title="Turn the copies evenly once round the circle">Full circle</button>')
      .addEventListener('click', () => { set({ angle: round(360 / (s.copies + 1)) }); ctx.renderOptions() })
    slider('Fade', 'turn-fade', s.fade, 0, 40, '%', v => set({ fade: v }))
    slider('Scale each', 'turn-scale', s.scale, 80, 120, '%', v => set({ scale: v }))
    slider('Hue each', 'turn-hue', s.hue, -60, 60, '°', v => set({ hue: v }))
    const blend = add(`<label for="turn-blend">Blend <select id="turn-blend">${[['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten']]
      .map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`).querySelector('select')
    blend.value = s.blend; blend.addEventListener('change', () => { set({ blend: blend.value }); blend.blur() })
    toggle('turn-mirror', 'Kaleidoscope', s.mirror, 'Mirror every other copy, as the mirrors in a kaleidoscope do', () => set({ mirror: !s.mirror }))
    if (s.scope) toggle('turn-clip', 'Clip to scope', s.clip, 'Cut the copies at the scope\'s frame', () => set({ clip: !s.clip }))
    toggle('turn-live', 'Live', s.live, 'The copies follow the original as you keep drawing', () => set({ live: !s.live }))
    add('<span class="sep"></span>')
    add('<button id="turn-cancel" class="text" title="Esc">Cancel</button>').addEventListener('click', cancel)
    add('<button id="turn-apply" class="primary" title="Enter">Apply</button>').addEventListener('click', apply)
    add('<span class="hint">Drag anywhere to turn the copy (Shift: 15° steps); drag the pivot to move it; arrows turn by 1°. Enter applies, Esc cancels.</span>')
  }

  return { get active() { return !!mode }, start, apply, cancel, tool, keydown, renderBar, update, withoutLiveCopies, rebuildAll, detach, isTurn,
    redraw() { if (mode) draw() } }
}
