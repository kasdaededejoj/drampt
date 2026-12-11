// Alt+Q panels (1.1.11). Point at anything and press Alt+Q for its deeper options, each with one
// plain line on what it does. Right-click opens one too (a button, a menu row, an Outliner row, a
// 3D piece; on the 2D canvas right-click stays the brush wheel), and so does a long-press on a
// touch screen. The panel opens beside what you pointed at and never covers it. Drag it by its
// title; the pin keeps it open, and where you put it, after a reload. Alt+Q again, Esc or a click
// outside closes it (a pinned one stays). One unpinned panel at a time.
//
// app.js says what a panel holds. resolve(el, x, y, via) names the panel for what is under the
// pointer, { key, anchor, canvas }, and build(key) returns { title, rows } (null when it can't
// show now: a 3D panel while in 2D). Rows are plain descriptions:
//   { type: 'seg' | 'cards' | 'swatches', label, help, options: [{ value, label, help, img, title }],
//     value(), set(v), preview?(v), previewEnd?() }      (hovering a choice previews it)
//   { type: 'range', label, help, min, max, step, unit, value(), set(v) }
//   { type: 'toggle', label, help, value(), set(on) }
//   { type: 'actions', label, help, actions: [{ label, help, run, disabled, id, pressed }] }
//   { type: 'info', text, keyText }      { type: 'heading', text }
// Any row may name its keys: keys: ['size-down', 'size-up'] (keyLabel turns each into a key cap),
// or keyText: 'B'.

const STORE = 'drampt.panels.v1'
const HOLD = 350            // ms: Alt+Q held this long over the empty canvas shows the key map
const PRESS = 500           // ms: a long-press on a touch screen
const GAP = 8
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const PIN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 1.8l4.2 4.2-1.5.5-2.4 2.4.2 3.2-1.3 1.3-2.7-2.7-3.9 3.9H2v-.6l3.9-3.9-2.7-2.7 1.3-1.3 3.2.2 2.4-2.4z" fill="currentColor"/></svg>'

// ---- left-hand keys (1.1.11): the settings you change most, under the left hand while the pen
// draws. Read by position (KeyboardEvent.code), so a Mac's Option characters don't get in the way.
// Shift + 1…0 is opacity 10…100 % (as Photoshop) and stays as it is; the rest can be changed.
const KEY_STORE = 'drampt.keys.v1'
export const KEY_DEFAULTS = {
  'size-down': 'Digit1', 'size-up': 'Digit2', 'smooth-down': 'Digit3', 'smooth-up': 'Digit4', pressure: 'Digit5',
  'sym-x': 'Alt+Digit1', 'sym-y': 'Alt+Digit2', 'sym-z': 'Alt+Digit3', 'draw-kind': 'KeyG',
}
export const KEY_NAMES = {
  'size-down': 'Smaller (thinner)', 'size-up': 'Bigger (thicker)', 'smooth-down': 'Less Smoothing (Strength, Depth)', 'smooth-up': 'More Smoothing (Strength, Depth)',
  pressure: 'Pressure on or off', 'sym-x': 'Symmetry on or off (3D: X)', 'sym-y': 'Next symmetry (3D: Y)', 'sym-z': '3D symmetry Z', 'draw-kind': '3D Draw: Ink or Forms', opacity: 'Opacity 10…100 %',
}
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
export function comboOf(ev) {
  if (ev.ctrlKey || ev.metaKey || /^(Alt|Shift|Control|Meta)(Left|Right)?$/.test(ev.code)) return null
  return `${ev.altKey ? 'Alt+' : ''}${ev.shiftKey ? 'Shift+' : ''}${ev.code}`
}
export function comboLabel(combo) {
  if (!combo) return ''
  return combo.replace(/^Alt\+/, MAC ? '⌥' : 'Alt ').replace(/Shift\+/, '⇧').replace(/Digit(\d)/, '$1').replace(/Key([A-Z])/, '$1')
    .replace(/^Bracket(Left|Right)$/, m => (m === 'BracketLeft' ? '[' : ']')).replace(/^(Minus|Equal|Backquote|Semicolon|Quote|Comma|Period|Slash|Backslash)$/, m => ({ Minus: '-', Equal: '=', Backquote: '`', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' })[m])
}
function createKeys() {
  let mine = {}
  try { mine = JSON.parse(localStorage.getItem(KEY_STORE)) || {} } catch (_) { /* none saved */ }
  const binding = action => mine[action] ?? KEY_DEFAULTS[action]
  const store = () => { try { localStorage.setItem(KEY_STORE, JSON.stringify(mine)) } catch (_) { /* storage blocked */ } }
  return {
    binding,
    // What a key press does: { action, value } (Shift + a digit: opacity), or null.
    actionFor(ev) {
      const combo = comboOf(ev); if (!combo) return null
      const d = /^Shift\+Digit(\d)$/.exec(combo)
      if (d) return { action: 'opacity', value: d[1] === '0' ? 100 : Number(d[1]) * 10 }
      const action = Object.keys(KEY_DEFAULTS).find(a => binding(a) === combo)
      return action ? { action } : null
    },
    label: action => action === 'opacity' ? '⇧1…0' : comboLabel(binding(action)),
    set(action, combo) { if (combo === KEY_DEFAULTS[action]) delete mine[action]; else mine[action] = combo; store() },
    reset() { mine = {}; store() },
    get changed() { return Object.keys(mine) },
  }
}

// ---- pen arrows (1.1.11): Alt + right-click (or Alt + the pen's side button) shows arrows round
// the pen tip, each named with its setting and value: → ← width, ↑ ↓ Smoothing (Strength or Depth
// in Sculpt and Relief), ↗ ↙ opacity (2D). The arrow you move toward lights up and the rest fade;
// a sample shows the line you'll get. labels: { h, v, d } (only the ones the tool has).
const R = 58
const ARROW_AT = { 'h+': [1, 0, '→'], 'h-': [-1, 0, '←'], 'v+': [0, -1, '↑'], 'v-': [0, 1, '↓'], 'd+': [0.72, -0.72, '↗'], 'd-': [-0.72, 0.72, '↙'] }
const LABEL_AT = { h: `translate(${R + 18}px, -11px)`, v: `translate(-50%, ${-R - 40}px)`, d: `translate(${Math.round(0.72 * R) + 16}px, ${-Math.round(0.72 * R) - 34}px)` }
export function createArrows() {
  let el = null
  function show(x, y, labels) {
    hide()
    el = document.createElement('div'); el.id = 'penArrows'; el.setAttribute('aria-hidden', 'true')
    el.style.left = `${x}px`; el.style.top = `${y}px`
    let html = ''
    for (const [k, [ax, ay, glyph]] of Object.entries(ARROW_AT)) {
      if (labels[k[0]] === undefined) continue
      html += `<span class="pa" data-axis="${k[0]}" style="transform: translate(${Math.round(ax * R) - 13}px, ${Math.round(ay * R) - 13}px)">${glyph}</span>`
    }
    for (const a of Object.keys(LABEL_AT)) if (labels[a] !== undefined) html += `<span class="pl" data-axis="${a}" style="transform: ${LABEL_AT[a]}"></span>`
    el.innerHTML = html + '<img class="psample" alt="" hidden>'
    document.body.appendChild(el)
    update(labels, null)
  }
  function update(labels, axis, sample) {
    if (!el) return
    for (const [a, text] of Object.entries(labels)) { const l = el.querySelector(`.pl[data-axis="${a}"]`); if (l) l.textContent = text }
    el.classList.toggle('chosen', !!axis)
    for (const n of el.querySelectorAll('[data-axis]')) n.classList.toggle('lit', n.dataset.axis === axis)
    if (sample !== undefined) { const img = el.querySelector('.psample'); img.hidden = !sample; if (sample && img.src !== sample) img.src = sample }
  }
  function hide() { el?.remove(); el = null }
  return { show, update, hide, get shown() { return !!el } }
}
// How far a drag along an arrow goes: the same both ways (left takes off what right adds), and
// faster the further you move: 20 px gives 23, 100 px 167, 150 px 300, 200 px 467.
export const reach = d => Math.sign(d) * (Math.abs(d) + d * d / 150)
// Which way a drag went, for the arrows: 'h' (left or right), 'v' (up or down) or 'd' (the
// diagonal), from its angle; a direction the tool has nothing for goes to the nearest it has.
export function arrowAxis(dx, dy, has) {
  const a = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI     // 0 level, 90 straight up or down
  const order = a >= 60 ? ['v', 'd', 'h'] : a > 30 ? ['d', ...(a >= 45 ? ['v', 'h'] : ['h', 'v'])] : ['h', 'd', 'v']
  return order.find(k => has[k])
}
// A line for the arrows' sample: a gentle wave as wide as the setting, as wobbly as your hand
// would be with that much Smoothing.
export function sampleWave(width, smoothing, color = '#222') {
  const j = (1 - smoothing / 100) * 5, pts = []
  for (let i = 0; i <= 40; i++) { const x = 12 + i * 3.15, n = Math.sin(i * 2.7) * 0.6 + Math.sin(i * 7.3) * 0.4; pts.push(`${x.toFixed(1)},${(28 + Math.sin(i / 6.5) * 11 + n * j).toFixed(1)}`) }
  const w = Math.max(0.8, Math.min(30, width))
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 56"><polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/></svg>`)}`
}
// Tells once per tool that the arrows moved (width used to be up and down).
export function arrowsNews(tool, say) {
  try {
    const seen = JSON.parse(localStorage.getItem('drampt.arrows.v1') || '{}')
    if (seen[tool]) return
    seen[tool] = 1; localStorage.setItem('drampt.arrows.v1', JSON.stringify(seen))
  } catch (_) { return }
  say('New: → ← width, ↑ ↓ ' + (tool === 'edit' ? 'Strength or Depth' : 'Smoothing') + (tool === '2d' ? ', ↗ ↙ opacity.' : '.') + ' (Width used to be up and down.)')
}

export function createExtend({ resolve, build, say = () => {}, keyLabel = null, keyMap = null, onOpen = () => {}, safeTop = () => GAP,
  keyJobs = null, keyTaken = () => null }) {
  const keys = createKeys()
  keyLabel ??= keys.label
  keyMap ??= keyJobs ? on => (on ? showMap(false) : hideMap()) : null
  const panels = new Map()          // key -> { key, el, body, pinned, anchor, spec, sig, ctl, preview }
  let saved = load()                // pinned panels: key -> { x, y }
  let pointer = { x: innerWidth / 2, y: innerHeight / 2, el: null }
  let altQ = null                   // Alt+Q held over the empty canvas: { t, timer, map }
  let pressed = 0                   // when a long-press last opened a panel
  let z = 40

  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {} } catch (_) { return {} } }
  function store() { try { localStorage.setItem(STORE, JSON.stringify(saved)) } catch (_) { /* storage blocked */ } }

  const unpinned = () => [...panels.values()].find(p => !p.pinned)
  const pointRect = (x, y) => ({ left: x - 14, right: x + 14, top: y - 14, bottom: y + 14 })
  const rectOf = a => a?.getBoundingClientRect ? a.getBoundingClientRect() : a

  // ---- what is under the pointer
  function targetAt(x, y, via, el = document.elementFromPoint(x, y)) {
    const inside = el?.closest?.('.xpanel')
    if (inside) return { inPanel: inside.dataset.key }
    const t = el && resolve(el, x, y, via)
    if (!t) return null
    return { ...t, anchor: t.anchor || pointRect(x, y) }
  }

  // ---- opening and closing
  function open(key, anchor, { pinned = false, at = null, via = 'key' } = {}) {
    let p = panels.get(key)
    if (p) { front(p); if (!p.pinned && anchor) { p.anchor = anchor; place(p) } return p }
    for (const q of [...panels.values()]) if (!q.pinned) close(q.key)
    const el = document.createElement('div')
    el.className = 'xpanel'; el.dataset.key = key; el.setAttribute('role', 'dialog')
    el.innerHTML = `<div class="xhead"><span class="xtitle"></span>` +
      `<button class="xpin" aria-pressed="false" title="Pin: keep this panel open, here, after a reload too">${PIN}</button>` +
      '<button class="xclose" title="Close (Esc or Alt+Q)" aria-label="Close">×</button></div><div class="xbody"></div>'
    p = { key, el, body: el.querySelector('.xbody'), pinned, anchor, via, spec: null, sig: '', ctl: [], preview: null }
    panels.set(key, p)
    document.body.appendChild(el)
    el.querySelector('.xclose').addEventListener('click', () => close(key, true))
    el.querySelector('.xpin').addEventListener('click', () => pin(p, !p.pinned))
    dragBy(p, el.querySelector('.xhead'))
    el.addEventListener('pointerdown', () => front(p))
    if (!render(p)) {
      if (!pinned) { el.remove(); panels.delete(key); return null }
    }
    if (at) moveTo(p, at.x, at.y); else place(p)
    pinMark(p)
    front(p)
    onOpen(key, via)
    return p
  }
  function close(key, unpin = false) {
    const p = panels.get(key); if (!p) return
    endPreview(p)
    p.el.remove(); panels.delete(key)
    if (unpin && saved[key]) { delete saved[key]; store() }
  }
  function front(p) { p.el.style.zIndex = String(++z) }
  function pin(p, on) {
    p.pinned = on
    if (on) { saved[p.key] = { x: Math.round(p.el.offsetLeft), y: Math.round(p.el.offsetTop) } } else delete saved[p.key]
    store(); pinMark(p)
    say(on ? `${p.spec?.title || 'Panel'} pinned: it stays open, here, after a reload too.` : `${p.spec?.title || 'Panel'} unpinned.`)
  }
  function pinMark(p) {
    p.el.classList.toggle('pinned', p.pinned)
    const b = p.el.querySelector('.xpin')
    b.setAttribute('aria-pressed', String(p.pinned))
    b.hidden = p.spec?.pinnable === false
  }
  function openTarget(t, via) {
    const anchor = rectOf(t.anchor)       // (before t.before(), which may redraw what it points at)
    t.before?.()
    const p = open(t.key, anchor, { via })
    if (!p) say('Nothing more to show for that.')
    return p
  }

  // ---- where it goes: beside the anchor, inside the window. Under a bar along the top (the top
  // bar, the options bar), above one along the bottom (Lite's options), else right or left.
  function place(p) {
    if (document.body.classList.contains('phone')) { p.el.classList.add('sheet'); return }
    const r = rectOf(p.anchor) || pointRect(pointer.x, pointer.y)
    const W = innerWidth, H = innerHeight, top = Math.max(GAP, Math.min(safeTop(), r.top))
    // Beside its target, a tall panel keeps below the bars along the top and scrolls inside.
    p.el.style.maxHeight = ''
    if (p.el.offsetHeight > H - top - GAP && r.bottom > H * 0.2 && r.top < H * 0.8) p.el.style.maxHeight = `${H - top - GAP}px`
    const w = p.el.offsetWidth, h = p.el.offsetHeight
    const side = Math.max(top, Math.min(r.top, H - GAP - h))
    const spots = {
      right: () => r.right + GAP + w <= W - GAP && [r.right + GAP, side],
      left: () => r.left - GAP - w >= GAP && [r.left - GAP - w, side],
      below: () => r.bottom + GAP + h <= H - GAP && [r.left, r.bottom + GAP],
      above: () => r.top - GAP - h >= GAP && [r.left, r.top - GAP - h],
    }
    const order = r.bottom < H * 0.2 ? ['below', 'right', 'left', 'above'] : r.top > H * 0.8 ? ['above', 'right', 'left', 'below'] : ['right', 'left', 'below', 'above']
    const fit = order.map(k => spots[k]()).find(Boolean)
    if (fit) { moveTo(p, ...fit); return }
    // Nothing fits beside it (a piece that fills the view): the side with more room, from the top.
    moveTo(p, r.left > W - r.right ? GAP : W - w - GAP, GAP)
  }
  function moveTo(p, x, y) {
    const w = p.el.offsetWidth, h = p.el.offsetHeight
    p.el.style.left = `${Math.round(Math.max(GAP, Math.min(innerWidth - w - GAP, x)))}px`
    p.el.style.top = `${Math.round(Math.max(GAP, Math.min(innerHeight - Math.min(h, 60) - GAP, y)))}px`
  }
  function dragBy(p, head) {
    head.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button') || ev.button !== 0) return
      ev.preventDefault()
      p.el.classList.remove('sheet')
      const ox = ev.clientX - p.el.offsetLeft, oy = ev.clientY - p.el.offsetTop
      head.setPointerCapture(ev.pointerId)
      const move = e => moveTo(p, e.clientX - ox, e.clientY - oy)
      const up = () => {
        head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up)
        if (p.pinned) { saved[p.key] = { x: p.el.offsetLeft, y: p.el.offsetTop }; store() }
      }
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up)
    })
  }

  // ---- what it shows
  const signature = rows => rows.map(r => `${r.type}:${r.label || r.text || ''}:${(r.options || r.actions || []).length}`).join('|')
  function render(p) {
    const spec = build(p.key)
    if (!spec) { p.el.hidden = true; p.spec = null; return false }
    p.el.hidden = false
    p.el.querySelector('.xtitle').textContent = spec.title
    p.el.setAttribute('aria-label', `${spec.title} options`)
    p.el.classList.toggle('wide', !!spec.wide)
    const sig = signature(spec.rows)
    if (p.spec && sig === p.sig) {           // the same rows: refresh their values in place
      spec.rows.forEach((row, i) => p.ctl[i].update(row))
    } else {
      endPreview(p)
      p.body.innerHTML = ''
      p.ctl = spec.rows.map(row => { const c = rowFor(p, row); p.body.appendChild(c.el); return c })
    }
    p.spec = spec; p.sig = sig
    return true
  }
  let pending = 0
  function refresh() {                       // values changed somewhere: show them (once a frame)
    if (pending) return
    pending = requestAnimationFrame(() => {
      pending = 0
      for (const p of [...panels.values()]) {
        const shown = render(p)
        if (!shown && !p.pinned) close(p.key)
        else if (shown) pinMark(p)
      }
      restore()
    })
  }
  function restore() {                       // pinned panels that can show now (after a reload, or back in 2D or 3D)
    for (const [key, at] of Object.entries(saved)) if (!panels.has(key)) open(key, null, { pinned: true, at, via: 'pin' })
  }

  // A row's keys as key caps; a click on one, then a key, changes it (Shift + 1…0 stays).
  function keysHtml(row) {
    const caps = (row.keys || []).map(id => [id, keyLabel(id)]).filter(([, l]) => l)
      .map(([id, l]) => `<kbd data-action="${id}" title="${esc(KEY_NAMES[id] || '')}: click, then press a new key">${esc(l)}</kbd>`)
    if (row.keyText) caps.push(`<kbd>${esc(row.keyText)}</kbd>`)
    return caps.length ? `<span class="xkeys">${caps.join('')}</span>` : ''
  }
  let rebind = null
  function startRebind(action, chip) {
    if (action === 'opacity') { say('Shift + 1…0 stays as it is, as in Photoshop.'); return }
    stopRebind(false)
    rebind = { action, chip }
    chip.classList.add('listening'); chip.textContent = '…'
    say(`Press the new key for "${KEY_NAMES[action]}". Esc keeps ${keys.label(action)}.`)
  }
  function stopRebind(redraw = true) {
    if (!rebind) return
    rebind = null
    if (redraw) for (const p of panels.values()) { p.sig = ''; render(p) }
  }
  function rebindKey(ev) {
    if (/^(Alt|Shift|Control|Meta|OS)/.test(ev.key)) return            // (a modifier alone: wait for the key)
    ev.preventDefault(); ev.stopImmediatePropagation()
    if (ev.key === 'Escape') { say('Kept as it was.'); stopRebind(); return }
    const combo = comboOf(ev)
    if (!combo) { say('Ctrl and Cmd keys stay the browser\'s. Pick another, or Esc.'); return }
    if (combo === keys.binding(rebind.action)) { stopRebind(); return }
    const other = Object.keys(KEY_DEFAULTS).find(a => a !== rebind.action && keys.binding(a) === combo)
    const taken = other ? KEY_NAMES[other] : /^Shift\+Digit\d$/.test(combo) ? 'Opacity (Shift + 1…0)' : keyTaken(combo)
    if (taken) {
      say(`${comboLabel(combo)} is already ${taken}. Pick another, or Esc.`)
      rebind.chip.classList.remove('refused'); void rebind.chip.offsetWidth; rebind.chip.classList.add('refused')
      return
    }
    const action = rebind.action
    keys.set(action, combo)
    say(`${KEY_NAMES[action]}: ${comboLabel(combo)}. Kept in this browser; Reset keys (in the key map) puts them all back.`)
    stopRebind()
  }

  // ---- the key map: hold Alt+Q over the empty canvas (or Key map in a panel, which stays until
  // Esc or a click): the left of the keyboard, each key's job for the tool in hand.
  const MAP_ROWS = [['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'], ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT'],
    ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG'], ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB']]
  let mapEl = null, mapSticky = false
  function showMap(sticky) {
    hideMap()
    const spec = keyJobs()
    mapSticky = sticky
    mapEl = document.createElement('div'); mapEl.id = 'keyMap'; mapEl.setAttribute('role', 'dialog'); mapEl.setAttribute('aria-label', 'Key map')
    mapEl.innerHTML = `<div class="kmhead"><b>${esc(spec.title)}</b><span>${sticky ? 'Esc or a click outside closes it' : 'Let go of Alt+Q to close it'}</span></div>` +
      MAP_ROWS.map((row, i) => `<div class="kmrow" style="margin-left:${i * 22}px">${row.map(code => {
        const job = spec.jobs[code]
        return `<div class="kmcap${job ? '' : ' idle'}${spec.mine?.includes(code) ? ' mine' : ''}" data-code="${code}"><b>${esc(comboLabel(code))}</b><span>${esc(job || '')}</span></div>`
      }).join('')}</div>`).join('') +
      `<div class="kmmore">${[...(spec.mine || []).filter(c => !MAP_ROWS.flat().includes(c) && spec.jobs[c]).map(c => [comboLabel(c), spec.jobs[c], 'mine']), ...(spec.more || [])]
        .map(([k, t, m]) => `<span${m ? ' class="mine"' : ''}><kbd>${esc(k)}</kbd> ${esc(t)}</span>`).join('')}</div>` +
      (sticky ? `<div class="kmfoot"><span>Change a key: click its key cap in a panel (Alt+Q), then press the new key.</span><button type="button" class="text" id="keysReset"${keys.changed.length ? '' : ' disabled'}>Reset keys</button></div>` : '')
    document.body.appendChild(mapEl)
    mapEl.querySelector('#keysReset')?.addEventListener('click', () => {
      keys.reset(); say('Keys put back as they came.')
      for (const p of panels.values()) { p.sig = ''; render(p) }
      showMap(true)
    })
  }
  function hideMap() { mapEl?.remove(); mapEl = null }
  function rowFor(p, row) {
    const el = document.createElement('div')
    el.className = `xrow x-${row.type}`
    const cur = { row }
    const help = text => { const h = el.querySelector('.xhelp'); if (h) h.textContent = text ?? cur.row.help ?? '' }
    const head = row.label ? `<div class="xline"><span class="xlabel">${esc(row.label)}</span>${keysHtml(row)}</div>` : ''
    const helpLine = row.help !== undefined || row.options?.some(o => o.help) || row.actions?.some(a => a.help) ? `<div class="xhelp">${esc(row.help || '')}</div>` : ''
    let update = () => {}
    if (row.type === 'heading') {
      el.innerHTML = `<span class="xheading">${esc(row.text)}</span>`
      update = r => { cur.row = r; el.firstChild.textContent = r.text }
    } else if (row.type === 'info') {
      el.innerHTML = `<div class="xline"><span class="xinfo">${esc(row.text)}</span>${keysHtml(row)}</div>`
      update = r => { cur.row = r; el.querySelector('.xinfo').textContent = r.text }
    } else if (row.type === 'seg' || row.type === 'cards' || row.type === 'swatches') {
      el.innerHTML = `${head}<div class="xchoices" role="group" aria-label="${esc(row.label || '')}"></div>${helpLine}`
      const box = el.querySelector('.xchoices')
      const buttons = row.options.map(o => {
        const b = document.createElement('button')
        b.type = 'button'; b.dataset.value = String(o.value)
        if (row.type === 'swatches') { b.className = 'xswatch'; b.style.background = o.value; b.title = o.title || o.label || o.value; b.setAttribute('aria-label', o.label || o.value) }
        else if (row.type === 'cards') { b.className = 'xcard'; b.innerHTML = `<span class="ximg">${o.img || ''}</span><span>${esc(o.label)}</span>` }
        else b.textContent = o.label
        if (o.title && row.type !== 'swatches') b.title = o.title
        b.addEventListener('pointerenter', ev => {
          help(o.help)
          if (ev.pointerType !== 'touch' && cur.row.preview) startPreview(p, cur, o.value)
        })
        b.addEventListener('click', () => {
          endPreview(p)
          cur.row.set(o.value)
          refresh()
        })
        box.appendChild(b)
        return b
      })
      box.addEventListener('pointerleave', () => { help(); endPreview(p) })
      update = r => {
        cur.row = r
        const v = r.value?.()
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(String(r.options[i].value) === String(v))))
      }
    } else if (row.type === 'range') {
      el.innerHTML = `${head}<div class="xctl"><input type="range" min="${row.min}" max="${row.max}" step="${row.step || 1}" aria-label="${esc(row.label)}"><span class="xval"></span></div>${helpLine}`
      const input = el.querySelector('input'), val = el.querySelector('.xval')
      const show = v => { val.textContent = `${v}${cur.row.unit ?? ''}` }
      input.addEventListener('input', () => { const v = Number(input.value); cur.row.set(v); show(cur.row.value()) })
      input.addEventListener('change', () => { cur.row.commit?.(Number(input.value)); refresh() })
      update = r => {
        cur.row = r
        if (document.activeElement !== input || !input.matches(':active')) input.value = r.value()
        show(r.value())
      }
    } else if (row.type === 'toggle') {
      el.innerHTML = `<div class="xline"><span class="xlabel">${esc(row.label)}</span>${keysHtml(row)}<button type="button" class="xswitch" role="switch" aria-label="${esc(row.label)}"><span></span></button></div>${helpLine}`
      const b = el.querySelector('.xswitch')
      b.addEventListener('click', () => { cur.row.set(!cur.row.value()); refresh() })
      update = r => { cur.row = r; b.setAttribute('aria-checked', String(!!r.value())) }
    } else if (row.type === 'fields') {          // exact numbers: { fields: [{ label, value(), set(v) }], step, unit }
      el.innerHTML = `${head}<div class="xfields">${row.fields.map((f, i) => `<label><span>${esc(f.label)}</span><input type="number" step="${row.step || 1}" data-i="${i}" aria-label="${esc(`${row.label} ${f.label}`)}"></label>`).join('')}${row.unit ? `<span class="xunit">${esc(row.unit)}</span>` : ''}</div>${helpLine}`
      const inputs = [...el.querySelectorAll('input')]
      inputs.forEach((input, i) => input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) cur.row.fields[i].set(v); input.blur(); refresh() }))
      update = r => { cur.row = r; inputs.forEach((input, i) => { if (document.activeElement !== input) input.value = String(r.fields[i].value()) }) }
    } else if (row.type === 'actions') {
      el.innerHTML = `${head}<div class="xactions"></div>${helpLine}`
      const box = el.querySelector('.xactions')
      const buttons = row.actions.map(a => {
        const b = document.createElement('button')
        b.type = 'button'; b.className = 'text'; b.textContent = a.label
        if (a.id) b.id = a.id
        if (a.cls) b.className += ` ${a.cls}`
        if (a.title) b.title = a.title
        b.addEventListener('pointerenter', () => help(a.help))
        b.addEventListener('click', () => { const i = buttons.indexOf(b); cur.row.actions[i].run(); refresh() })
        box.appendChild(b)
        return b
      })
      box.addEventListener('pointerleave', () => help())
      update = r => {
        cur.row = r
        buttons.forEach((b, i) => {
          const a = r.actions[i]
          b.disabled = !!a.disabled
          if (a.pressed !== undefined) b.setAttribute('aria-pressed', String(!!a.pressed)); else b.removeAttribute('aria-pressed')
        })
      }
    }
    update(row)
    for (const k of el.querySelectorAll('kbd[data-action]')) k.addEventListener('click', ev => { ev.stopPropagation(); startRebind(k.dataset.action, k) })
    return { el, update }
  }

  // ---- hovering a choice previews it; leaving, Esc or closing puts it back
  function startPreview(p, cur, v) {
    if (p.preview && p.preview.cur !== cur) endPreview(p)
    p.preview = { cur }
    cur.row.preview(v)
  }
  function endPreview(p) {
    const pv = p.preview; if (!pv) return
    p.preview = null
    pv.cur.row.previewEnd?.()
  }

  // ---- input
  addEventListener('pointermove', ev => { pointer = { x: ev.clientX, y: ev.clientY } }, true)
  addEventListener('pointerdown', ev => {
    pointer = { x: ev.clientX, y: ev.clientY }
    if (!ev.target.closest?.('.xpanel')) { const p = unpinned(); if (p) close(p.key) }
    if (mapEl && mapSticky && !ev.target.closest?.('#keyMap')) hideMap()
    if (rebind && !ev.target.closest?.('kbd[data-action]')) { say('Kept as it was.'); stopRebind() }
    pressStart(ev)
  }, true)

  const typingText = () => {
    const el = document.activeElement
    return !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && /^(text|search|number|)$/.test(el.getAttribute('type') || '')))
  }
  const isAltQ = ev => ev.code === 'KeyQ' && ev.altKey && !ev.ctrlKey && !ev.metaKey
  addEventListener('keydown', ev => {
    if (rebind) { rebindKey(ev); return }
    if (mapEl && mapSticky && ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); hideMap(); return }
    if (isAltQ(ev)) {
      if (typingText()) return
      ev.preventDefault(); ev.stopImmediatePropagation()
      if (ev.repeat || altQ) return
      const t = targetAt(pointer.x, pointer.y, 'key')
      const open = unpinned()
      if (t?.inPanel || (open && t && open.key === t.key)) { if (open) close(open.key); return }
      if (!t) { if (open) close(open.key); else say('Point at a button, a menu row or a piece, then press Alt+Q.'); return }
      if (t.canvas && keyMap) {                // over the empty canvas: a tap opens the tool's panel, a hold the key map
        altQ = { t, map: false, timer: setTimeout(() => { if (altQ) { altQ.map = true; keyMap(true) } }, HOLD) }
        return
      }
      openTarget(t, 'key')
      return
    }
    if (ev.key === 'Escape') {
      const p = unpinned() || [...panels.values()].find(q => q.preview)
      if (!p) return
      ev.preventDefault(); ev.stopImmediatePropagation()
      if (p.pinned) endPreview(p); else close(p.key)
    }
  }, true)
  addEventListener('keyup', ev => {
    if (!altQ || !(ev.code === 'KeyQ' || ev.key === 'Alt')) return
    const a = altQ; altQ = null
    clearTimeout(a.timer)
    if (a.map) keyMap(false); else openTarget(a.t, 'key')
  }, true)
  addEventListener('blur', () => { if (altQ) { const a = altQ; altQ = null; clearTimeout(a.timer); if (a.map) keyMap(false) } })

  // Right-click on a button, a menu row or an Outliner row (canvases decide for themselves: 3D
  // calls openAt on a right-click without a drag).
  addEventListener('contextmenu', ev => {
    if (ev.target.closest?.('.xpanel')) { ev.preventDefault(); return }
    if (performance.now() - pressed < 900) { ev.preventDefault(); return }     // (the long-press already opened it)
    if (ev.target.closest?.('canvas, textarea, input:not([type=range]):not([type=checkbox]):not([type=color])')) return
    const t = targetAt(ev.clientX, ev.clientY, 'right', ev.target)
    if (!t || t.canvas || t.inPanel) return
    ev.preventDefault()
    openTarget(t, 'right')
  }, true)

  // A long-press (touch or pencil) on a button, menu row or Outliner row.
  let press = null
  function pressStart(ev) {
    clearTimeout(press?.timer); press = null
    if (ev.pointerType === 'mouse' || ev.button !== 0 || ev.target.closest?.('.xpanel, canvas, [data-own-hold]')) return
    const t = targetAt(ev.clientX, ev.clientY, 'press', ev.target)
    if (!t || t.canvas || t.inPanel) return
    press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, timer: setTimeout(() => {
      press = null; pressed = performance.now()
      openTarget(t, 'press')
      const swallow = e => { e.preventDefault(); e.stopPropagation() }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, { capture: true }), 900)
    }, PRESS) }
  }
  addEventListener('pointermove', ev => { if (press && ev.pointerId === press.id && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 8) { clearTimeout(press.timer); press = null } }, true)
  const pressEnd = ev => { if (press && ev.pointerId === press.id) { clearTimeout(press.timer); press = null } }
  addEventListener('pointerup', pressEnd, true); addEventListener('pointercancel', pressEnd, true)
  addEventListener('resize', () => { for (const p of panels.values()) moveTo(p, p.el.offsetLeft, p.el.offsetTop) })

  // ---- the readout: a small label beside the pen with the value a key just set ("Size 12 px")
  let readoutEl = null, readoutTimer = 0
  function readout(text, ms = 1100) {
    if (!readoutEl) { readoutEl = document.createElement('div'); readoutEl.id = 'keyReadout'; readoutEl.setAttribute('role', 'status'); document.body.appendChild(readoutEl) }
    readoutEl.textContent = text
    readoutEl.style.left = `${Math.min(innerWidth - 180, pointer.x + 18)}px`; readoutEl.style.top = `${Math.max(8, pointer.y - 34)}px`
    readoutEl.classList.add('on')
    clearTimeout(readoutTimer); readoutTimer = setTimeout(() => readoutEl.classList.remove('on'), ms)
  }

  return {
    keys, readout, showKeyMap: sticky => showMap(sticky), hideKeyMap: hideMap, get keyMapShown() { return !!mapEl },
    open: (key, anchor, opts) => open(key, anchor, opts),
    // A canvas asks for the panel at a point (3D: a right-click on a piece, a long-press).
    openAt(x, y, via = 'right') { const t = targetAt(x, y, via); if (t && !t.inPanel) return openTarget(t, via); return null },
    close: key => close(key ?? unpinned()?.key),
    closeAll() { for (const p of [...panels.values()]) if (!p.pinned) close(p.key) },
    refresh, restore,
    isOpen: key => panels.has(key) && !panels.get(key).el.hidden,
    get openKeys() { return [...panels.keys()].filter(k => !panels.get(k).el.hidden) },
    get pinned() { return Object.keys(saved) },
    get previewing() { return [...panels.values()].some(p => p.preview) },
  }
}
