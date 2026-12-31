// drampt editor: a small Photoshop/Illustrator-style drawing app.
//
// Everything on the sheet is vector (Paper.js items), so the SVG export keeps
// your lines editable. The brush turns stylus pressure into filled outlines
// (perfect-freehand, via brushes.js); the pen draws Bézier paths you can edit afterwards.
// Butterfly symmetry mirrors brush, eraser and pen strokes across the
// vertical centre line; a mirrored pair stays linked while you edit it.
//
// Runs entirely in the page. The only thing it talks to is the drampt server
// (POST /send) when you press Send, or, in the test page, Claude.

import { PRESETS, NIBS, FILLED_KINDS, presetSize, buildStroke, outlinePath, offsetPath, stitchAlong, fullPressure, floodMask, growMask, traceMask,
  spineOf, spinePath, spineFromPath, transformSpine, strokeFromSpine, baseOf, FEELS, feelPressure, steady, joinLines } from './brushes.js'
import * as fx from './fx.js'
import { setupFxPanel } from './fxpanel.js'
import { createWheel } from './wheel.js'
import { createTurn } from './turn.js'
import { sheetToPdf } from './pdf.js'
import { createVideoWriter, recordLive } from './mp4.js'
import { setupLayout, placeMenu } from './layout.js'
import { createExtend, createArrows, arrowAxis, arrowsNews, sampleWave, reach } from './extend.js'

const paper = window.paper
const $ = id => document.getElementById(id)

// ---- document ------------------------------------------------------------------
const SHEET = { w: 1200, h: 1600 }          // artboard size in px (Sheet mode)
const MAX_SIDE = 2400                       // pasted pictures are kept up to this size
const HISTORY_LIMIT = 60
const STORE_KEY = 'drampt.sheet.v1'

const ACCENT = '#3b8cf6'
const SWATCHES = ['#000000', '#262626', '#4d4d4d', '#808080', '#b3b3b3', '#d9d9d9', '#ffffff',
  '#7a1f1f', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2c6fbb', '#1f2f6b',
  '#6c3483', '#c2185b', '#8d6e63', '#d7c4a3', '#f3e9dc']

let extend = null                           // Alt+Q panels (extend.js), made before start()

const state = {
  tool: 'brush',
  color: '#000000',
  recent: [],
  brush: { preset: 'round', pressure: true },
  touchpad: { steady: 0, pressure: false, start: 'settle', trim: true, erase: false },
  penSeen: false,
  straight: false,         // (touch) strokes keep straight, as Shift does
  fingers: 'auto',         // (touch) 'auto': once a pencil is used fingers navigate; 'draw'; 'navigate'          // a stylus has been used here: Pressure feel shows in the options
  presets: JSON.parse(JSON.stringify(PRESETS)),   // each preset keeps its own settings
  eraser: { size: 30, mode: 'area', pressure: true },
  bucket: { tolerance: 32, contiguous: true, allLayers: false, opacity: 100, mode: 'normal' },   // (Photoshop's defaults)
  stitchPath: { distance: 6, side: 1 },
  pen: { width: 2, fill: false },
  symmetry: false,
  // Symmetry's mode (1.1.7): 'centre' (the vertical centre line, linked pairs), 'follow' (across a
  // line you pick, following its curve), 'around' (copies round the centre), 'angled' (a straight
  // line through the centre at an angle). `line`: the uid of the item Follow mirrors across.
  sym: { mode: 'centre', spokes: 8, kaleido: true, angle: 30, line: null },
  simplify: 4,
}

// ---- your brushes, remembered between visits ----------------------------------------------
// Each brush's settings and effects, which brush, Pressure, the Eraser, the Pen, your colours,
// and the brushes you saved yourself (＋ Save brush: entries in PRESETS marked `mine`).
const BRUSH_KEY = 'drampt.brushes.v1'
const deep = x => JSON.parse(JSON.stringify(x))
const SHIPPED = deep(PRESETS)
let brushTimer = 0
function saveBrushesNow() {
  clearTimeout(brushTimer); brushTimer = 0
  const mine = Object.fromEntries(Object.entries(PRESETS).filter(([, v]) => v.mine))
  try {
    localStorage.setItem(BRUSH_KEY, JSON.stringify({ v: 2, presets: state.presets, mine, brush: state.brush,
      eraser: state.eraser, bucket: state.bucket, pen: state.pen, touchpad: state.touchpad, sym: state.sym, penSeen: state.penSeen, fingers: state.fingers, color: state.color, recent: state.recent }))
  } catch (_) { /* full or blocked: fine */ }
}
const saveBrushes = () => { clearTimeout(brushTimer); brushTimer = setTimeout(saveBrushesNow, 300) }
addEventListener('pagehide', () => { if (brushTimer) saveBrushesNow() })
function loadBrushes() {
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(BRUSH_KEY) || 'null') } catch (_) { /* none */ }
  if (!saved) return
  // Saved before the Photoshop feel (v2): a Smoothing or Steady left at its old default follows
  // the new one; a value you set yourself stays.
  if (!saved.v) {
    const old = { round: 50, fineliner: 60, pencil: 40, marker: 50, glowpen: 60, neon: 70, shadowmarker: 50, grainpencil: 40, spray: 55, echobrush: 50 }
    for (const [id, was] of Object.entries(old)) if (saved.presets?.[id]?.smoothing === was) saved.presets[id].smoothing = SHIPPED[id].smoothing
    if (saved.touchpad?.steady === 12) saved.touchpad.steady = 0
  }
  for (const [id, def] of Object.entries(saved.mine || {})) PRESETS[id] = def
  for (const name of Object.keys(PRESETS)) {
    if (saved.presets?.[name]) state.presets[name] = { ...deep(PRESETS[name]), ...saved.presets[name] }
    else if (!state.presets[name]) state.presets[name] = deep(PRESETS[name])
  }
  if (saved.brush && PRESETS[saved.brush.preset]) Object.assign(state.brush, saved.brush)
  for (const k of ['eraser', 'bucket', 'pen', 'touchpad', 'sym']) if (saved[k]) Object.assign(state[k], saved[k])
  if (!['centre', 'follow', 'around', 'angled'].includes(state.sym.mode)) state.sym.mode = 'centre'
  if (typeof saved.color === 'string') state.color = saved.color
  state.penSeen = !!saved.penSeen
  if (['auto', 'draw', 'navigate'].includes(saved.fingers)) state.fingers = saved.fingers
  if (Array.isArray(saved.recent)) state.recent = saved.recent.slice(0, 10)
}
loadBrushes()
// Reset: a shipped brush back to how it ships; one of yours back to how you saved it.
function resetBrush(name) {
  state.presets[name] = deep(SHIPPED[name] || PRESETS[name])
  saveBrushesNow()
}

// Canvas settings that undo and autosave cover: Sheet or Infinite, and the
// scope, an area { x, y, w, h } that Copy, Copy SVG and Send are limited to.
const doc = { mode: 'sheet', scope: null }

// Symmetry mirrors across the scope's centre line, else the sheet's.
const scopeRect = () => new paper.Rectangle(doc.scope.x, doc.scope.y, doc.scope.w, doc.scope.h)
const currentAxis = () => doc.scope ? doc.scope.x + doc.scope.w / 2 : SHEET.w / 2

paper.setup($('stage'))
fx.install()      // effects: blur parts, grain dots, layer styles, adjusted pictures (fx.js)
paper.settings.handleSize = matchMedia('(pointer: coarse)').matches ? 12 : 7   // (touch: easier to hit)
paper.settings.hitTolerance = 4
const project = paper.project

// A brush stroke keeps its spine (the line you drew, see brushes.js) in data.spine.
// Paper sends every move, scale, rotation and mirror through Item#transform, so the
// spine follows its stroke from here. (Item data is copied shallowly on clone, so the
// spine is always replaced, never changed in place.)
const paperTransform = paper.Item.prototype.transform
paper.Item.prototype.transform = function (matrix, ...rest) {
  const out = paperTransform.call(this, matrix, ...rest)
  const spine = this._data && this._data.spine
  if (spine && matrix && !matrix.isIdentity()) this._data.spine = transformSpine(spine, matrix)
  return out
}
const view = paper.view

const boardLayer = new paper.Layer({ name: '__board' })
const boardRect = new paper.Path.Rectangle({ rectangle: [0, 0, SHEET.w, SHEET.h], fillColor: 'white',
  shadowColor: new paper.Color(0, 0, 0, 0.6), shadowBlur: 24, shadowOffset: [0, 6] })
const overlay = new paper.Layer({ name: '__overlay' })
let scopeMarks = null     // the dimmed surround and frame of the scope
const axisLine = new paper.Path.Line({ from: [SHEET.w / 2, -40], to: [SHEET.w / 2, SHEET.h + 40],
  strokeColor: '#c13cff', strokeWidth: 1, dashArray: [6, 4], strokeScaling: false, visible: false })
const cursorRing = new paper.Path.Circle({ center: [0, 0], radius: 10, strokeColor: '#000',
  strokeWidth: 1, strokeScaling: false, visible: false })
const cursorRing2 = cursorRing.clone()
cursorRing2.strokeColor = '#fff'
cursorRing2.dashArray = [3, 3]
const rubber = new paper.Path({ strokeColor: ACCENT, strokeWidth: 1, strokeScaling: false })

let uidCounter = 1
const nextUid = () => `i${Date.now().toString(36)}${(uidCounter++).toString(36)}`

// Layers: the top-level rows are layers and groups (a group is a Layer holding layers,
// with data.layerGroup). Drawing always goes into a layer, never straight into a group.
const contentLayers = () => project.layers.filter(l => l.data.content)
const isGroup = l => !!(l && l.data && l.data.layerGroup)
const subLayers = g => g.children.filter(c => c.data && c.data.content)
const leafLayers = () => contentLayers().flatMap(l => isGroup(l) ? subLayers(l) : [l])
const groupOf = l => isGroup(l && l.parent) ? l.parent : null
const shown = l => l.visible && (groupOf(l)?.visible ?? true)
const lockedNow = l => l.locked || !!groupOf(l)?.locked
let activeLayer = null
let activeGroup = null      // a group row picked in the Layers panel: its opacity and blend show

function addLayer(name, above = activeLayer) {
  const layer = new paper.Layer({ name, insert: false })
  layer.data = { content: true, uid: nextUid() }
  layer.insertAbove(above || contentLayers().at(-1) || boardLayer)
  overlay.bringToFront()
  activeLayer = layer
  return layer
}

function layerNameSuggestion(prefix) {
  const taken = new Set([...contentLayers(), ...leafLayers()].map(l => l.name))
  let n = 1
  while (taken.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

function editableLayer() {
  if (!activeLayer || !activeLayer.data.content) return null
  if (lockedNow(activeLayer)) { say('This layer is locked. Unlock it in the Layers panel.'); return null }
  if (!shown(activeLayer)) { say('This layer is hidden. Show it in the Layers panel.'); return null }
  return activeLayer
}

const hasContent = () => leafLayers().some(l => shown(l) && l.children.length > 0)

// ---- symmetry ------------------------------------------------------------------
function mirrored(item, axis) {
  const copy = item.clone({ insert: false })
  copy.scale(-1, 1, new paper.Point(axis, 0))
  return copy
}
// Pairs made before scopes existed mirror across the sheet's centre.
const axisOf = item => item.data?.axis ?? SHEET.w / 2

const findByUid = uid => uid ? project.getItem({ match: it => it.data && it.data.uid === uid }) : null

// Makes `item` and a mirrored copy a linked pair; the copy goes in the same layer.
function addTwin(item) {
  const twin = mirrored(item, axisOf(item))
  twin.data = { ...twin.data, uid: nextUid(), twin: item.data.uid }
  if (fx.isFx(twin)) twin.data.fxMirror = !item.data.fxMirror     // lit from the mirrored side
  item.data.twin = twin.data.uid
  twin.insertAbove(item)
  return twin
}

// Rebuilds an item's linked twin from it after an edit.
function syncTwin(item) {
  const twin = findByUid(item.data.twin)
  if (!twin) { delete item.data.twin; return }
  const fresh = mirrored(item, axisOf(item))
  const { fx: _list, ink: _ink, fxMirror: _mirror, ...kept } = twin.data
  fresh.data = { ...kept, spine: fresh.data.spine,
    ...(fx.isFx(fresh) ? { fx: fresh.data.fx, ink: fresh.data.ink, fxMirror: !item.data.fxMirror } : {}) }
  fresh.selected = false
  twin.replaceWith(fresh)
}

function unlinkTwin(item) {
  const twin = findByUid(item.data.twin)
  if (twin) delete twin.data.twin
  delete item.data.twin
}

// ---- Follow, Around and Angled symmetry (1.1.7) ----------------------------------------------
// Centre line is the linked pairs above. The others make copies as you draw: Follow mirrors
// across a line you pick (a stroke's spine or a pen path), following its curve, so a branch is
// the mirror for its leaves however it points; Around repeats round the centre (the scope's,
// else the sheet's), every other copy mirrored with Kaleidoscope; Angled mirrors across a straight
// line through the centre at an angle. A stroke and its copies share data.symSet: Move picks them
// together; each can be edited on its own.
const r2p = v => Math.round(v * 100) / 100
const symCentre = () => doc.scope ? new paper.Point(doc.scope.x + doc.scope.w / 2, doc.scope.y + doc.scope.h / 2) : new paper.Point(SHEET.w / 2, SHEET.h / 2)
const symNew = () => state.symmetry && state.sym.mode !== 'centre'
// Around and Angled: { m (paper.Matrix), odd (a mirror image) } for each copy.
function symMatrices() {
  const c = symCentre(), out = []
  if (state.sym.mode === 'angled') {
    out.push({ m: new paper.Matrix().rotate(state.sym.angle, c).scale(-1, 1, c).rotate(-state.sym.angle, c), odd: true })
  } else if (state.sym.mode === 'around') {
    const N = Math.max(2, Math.min(24, Math.round(state.sym.spokes))), flip = new paper.Matrix().scale(-1, 1, c)
    for (let k = 0; k < N; k++) {
      const turnK = new paper.Matrix().rotate(360 * k / N, c)
      if (k) out.push({ m: turnK, odd: false })
      if (state.sym.kaleido) out.push({ m: turnK.clone().append(flip), odd: true })
    }
  }
  return out
}
// Follow's mirror line: the picked item's spine (a brush stroke) or its path, as points.
let followCache = null
function followPoints() {
  const item = findByUid(state.sym.line)
  if (!item || !item.isInserted()) return null
  const key = `${state.sym.line}|${item.bounds}|${item.data.spine?.segs?.length ?? ''}`
  if (followCache?.key === key) return followCache.pts
  let path = item.data.spine ? spinePath(item.data.spine) : null
  if (!path) path = item instanceof paper.Path ? item : (item.getItems?.({ class: paper.Path, match: p => !fx.inPart(p) }) || [])[0]
  if (!path || path.length < 4) return null
  const L = path.length, n = Math.max(16, Math.min(800, Math.round(L / 2)))
  const pts = Array.from({ length: n + 1 }, (_, i) => path.getPointAt(Math.min(L, L * i / n)))
  followCache = { key, pts }
  return pts
}
// The mirror image of a point across the Follow line: the nearest point on it (its ends carry
// straight on), and as far again on the other side.
function followReflect() {
  const P = followPoints(); if (!P) return null
  const n = P.length - 1
  return p => {
    let best = null, bd = Infinity
    for (let i = 0; i < n; i++) {
      const a = P[i], ab = P[i + 1].subtract(a), L2 = ab.dot(ab) || 1
      let t = p.subtract(a).dot(ab) / L2
      if (i > 0) t = Math.max(0, t)
      if (i < n - 1) t = Math.min(1, t)
      const q = a.add(ab.multiply(t)), d = q.getDistance(p, true)
      if (d < bd) { bd = d; best = q }
    }
    return best.multiply(2).subtract(p)
  }
}
const reflectSpine = (spine, R) => ({ ...spine, segs: spine.segs.map(([x, y, ix, iy, ox, oy]) => {
  const p = R(new paper.Point(x, y)), hi = R(new paper.Point(x + ix, y + iy)).subtract(p), ho = R(new paper.Point(x + ox, y + oy)).subtract(p)
  return [p.x, p.y, hi.x, hi.y, ho.x, ho.y].map(r2p)
}) })
function reflectFollow(item, R) {
  if (item instanceof paper.Path) {
    for (const seg of item.segments) {
      const p = seg.point.clone(), np = R(p), ni = R(p.add(seg.handleIn)), no = R(p.add(seg.handleOut))
      seg.point = np; seg.handleIn = ni.subtract(np); seg.handleOut = no.subtract(np)
    }
  } else if (item.children) for (const c of item.children) reflectFollow(c, R)
  if (item._data?.spine) item._data.spine = reflectSpine(item._data.spine, R)
}
// The images symmetry makes of an item, not inserted: [{ item, odd }].
function symImages(item) {
  if (!state.symmetry) return []
  if (state.sym.mode === 'centre') return [{ item: mirrored(item, currentAxis()), odd: true }]
  if (state.sym.mode === 'follow') {
    const R = followReflect(); if (!R) return []
    const c = item.clone({ insert: false }); reflectFollow(c, R)
    return [{ item: c, odd: true }]
  }
  return symMatrices().map(({ m, odd }) => { const c = item.clone({ insert: false }); c.transform(m); return { item: c, odd } })
}
// Symmetry for a new item: its linked twin (Centre line) or its copies, inserted above it.
function addSymmetry(item) {
  if (!state.symmetry) return []
  if (state.sym.mode === 'centre') return [addTwin(item)]
  const imgs = symImages(item); if (!imgs.length) return []
  const set = item.data.symSet || nextUid()
  item.data.symSet = set
  let above = item
  return imgs.map(({ item: c, odd }) => {
    const { twin: _t, axis: _a, ...rest } = c.data
    c.data = { ...rest, uid: nextUid(), symSet: set }
    if (fx.isFx(c)) { if (odd) c.data.fxMirror = !item.data.fxMirror; if (state.sym.mode === 'follow') fx.refresh(c) }
    c.insertAbove(above); above = c
    return c
  })
}
// Pick the line Follow mirrors across (Pick line, then a click; or Alt-click with a drawing tool).
let pickingLine = false
function pickMirrorLine(point) {
  pickingLine = false
  const hit = hitItem(point)
  if (!hit) { say('Pick line: click a stroke or a pen path to mirror across.'); renderOptions(); return }
  const item = topItem(hit.item)
  if (!item.data.uid) item.data.uid = nextUid()
  state.sym.line = item.data.uid; followCache = null; saveBrushes()
  renderOptions(); refreshSymGuide()
  say('Follow: you\'re mirroring across that line now. Draw beside it; Alt-click another line to switch.')
}
// The guides: the Follow line, Around's spokes, Angled's line (Centre line has axisLine).
let symGuide = null
function refreshSymGuide() {
  symGuide?.remove(); symGuide = null
  axisLine.visible = state.symmetry && state.sym.mode === 'centre'
  if (!symNew()) return
  const g = new paper.Group({ insert: false }), c = symCentre(), R = 6000, PURPLE = '#c13cff'
  const line = (pts, opts = {}) => g.addChild(new paper.Path({ segments: pts, strokeColor: PURPLE, strokeWidth: 1, dashArray: [6, 4], strokeScaling: false, insert: false, ...opts }))
  if (state.sym.mode === 'follow') {
    const P = followPoints()
    if (P) {
      const a = P[0].add(P[0].subtract(P[1]).normalize(60 / view.zoom)), b = P.at(-1).add(P.at(-1).subtract(P.at(-2)).normalize(60 / view.zoom))
      line([a, ...P, b], { strokeWidth: 2, dashArray: [10, 4, 2, 4] })
    }
  }
  if (state.sym.mode === 'around') {
    const N = Math.round(state.sym.spokes)
    for (let k = 0; k < N; k++) line([c, c.add(new paper.Point(0, -R).rotate(360 * k / N))], k ? { opacity: 0.45 } : { strokeWidth: 1.5 })
  }
  if (state.sym.mode === 'angled') { const d = new paper.Point(0, -R).rotate(state.sym.angle); line([c.subtract(d), c.add(d)], { strokeWidth: 1.5 }) }
  if (state.sym.mode !== 'follow') g.addChild(new paper.Path.Circle({ center: c, radius: 4 / view.zoom, fillColor: PURPLE, insert: false }))
  g.locked = true
  overlay.addChild(g); symGuide = g
}

// ---- history (and autosave) ----------------------------------------------------
let current = null
const undoStack = []
const redoStack = []

// Effect parts are left out (they're rebuilt from each stroke on restore), so undo and the
// autosave stay the size of the strokes themselves.
function snapshot() {
  return turn.withoutLiveCopies(() => fx.withoutParts(contentLayers(), () => JSON.stringify({ layers: contentLayers().map(l => l.exportJSON({ asString: false })),
    active: leafLayers().indexOf(activeLayer), mode: doc.mode, scope: doc.scope })))
}

function restore(text) {
  clearSelection()
  for (const l of contentLayers()) l.remove()
  const data = JSON.parse(text)
  let layers = data.layers.map(json => {
    const layer = new paper.Layer({ insert: false })
    layer.importJSON(json)
    layer.data.content = true
    return layer
  })
  let below = boardLayer
  for (const l of layers) { l.insertAbove(below); below = l }
  fx.refreshAll(layers)
  turn.rebuildAll()                         // Live turns: their copies are made again
  layers = leafLayers()
  if (layers.length === 0) layers = [addLayer('Layer 1', contentLayers().at(-1) || boardLayer)]
  activeLayer = layers[Math.max(0, Math.min(data.active, layers.length - 1))] || layers[0]
  activeGroup = null
  overlay.bringToFront()
  doc.mode = data.mode === 'infinite' ? 'infinite' : 'sheet'
  doc.scope = data.scope || null
  refreshCanvas()
}

function commit() {
  fx.settle(g => { if (g.data.twin) syncTwin(g) })      // grain for strokes drafted while dragging
  turn.update()                                          // Live turns follow their original
  if (current !== null) undoStack.push(current)
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift()
  current = snapshot()
  redoStack.length = 0
  autosave()
  refresh()
}

function undo() {
  finishPen()
  if (!undoStack.length) return
  redoStack.push(current)
  current = undoStack.pop()
  restore(current)
  autosave(); refresh()
}

function redo() {
  if (!redoStack.length) return
  undoStack.push(current)
  current = redoStack.pop()
  restore(current)
  autosave(); refresh()
}

let saveTimer = 0
function saveNow() {
  clearTimeout(saveTimer); saveTimer = 0
  try { localStorage.setItem(STORE_KEY, current) } catch (_) { /* full or blocked: fine */ }
}
function autosave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 400)
}
// Closing or reloading the page saves straight away, not 400 ms later.
addEventListener('pagehide', () => { if (saveTimer) saveNow() })

// ---- Cleanse (Ctrl/Cmd+E): wipe everything drawn, keep the layers --------------------------
// A soft white band sweeps across the sheet; behind it the paper is clean. Esc during the sweep
// stops it. One undo brings everything back, and the sheet before is kept in the browser
// (⋯ → Bring back the cleansed sheet), since undo doesn't survive a reload. Locked layers stay.
const CLEANSED_KEY = 'drampt.cleansed.v1'
let cleansing = null
// `items`: wipe just these (Delete after Select all: what was selected, so hidden layers stay).
function cleanse({ instant = false, items = null } = {}) {
  if (is3d) { studio?.cleanse({ instant }); return }
  if (cleansing) return
  const targets = leafLayers().filter(l => !lockedNow(l) && l.children.length)      // (Live Turn copies follow their original)
  if (!targets.length || (items && !items.length)) { say(hasContent() ? 'Everything left is on locked layers.' : 'Nothing to cleanse.'); return }
  finishPen(); if (ft.active) ftCommit(); if (state.tool === 'hover') tools.hover.split()
  clearSelection()
  try { localStorage.setItem(CLEANSED_KEY, current) } catch (_) { /* full or blocked */ }
  const locked = leafLayers().some(l => lockedNow(l) && l.children.length && !l.data.turnCopy)
  const finish = () => {
    if (items) for (const it of items) { if (it.isInserted()) { unlinkTwin(it); it.remove() } }
    else for (const l of targets) l.removeChildren()
    commit()
    say(`Cleansed.${locked ? ' Locked layers were kept.' : ''} Ctrl/Cmd+Z brings it back.`)
  }
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return }
  // the sweep: white paper behind the band (drawn over the strokes), a soft edge ahead of it
  const area = doc.mode === 'sheet' ? new paper.Rectangle(0, 0, SHEET.w, SHEET.h).unite(view.bounds.intersect(contentBounds() || view.bounds)) : view.bounds
  const edge = 90 / view.zoom
  const marks = new paper.Group({ insert: false }); overlay.addChild(marks)
  const t0 = performance.now(), D = 450
  cleansing = { cancel() { cleansing = null; marks.remove(); say('Cleanse stopped: nothing was wiped.') } }
  const step = now => {
    if (!cleansing) return
    const t = Math.min(1, (now - t0) / D), x = area.left - edge + t * (area.width + 2 * edge)
    marks.removeChildren()
    if (x > area.left) marks.addChild(new paper.Path.Rectangle({ rectangle: [area.left, area.top, x - area.left, area.height], fillColor: 'white', insert: false }))
    marks.addChild(new paper.Path.Rectangle({ rectangle: [x, area.top, edge, area.height], insert: false,
      fillColor: { gradient: { stops: [['white', 0], [new paper.Color(1, 1, 1, 0), 1]] }, origin: [x, 0], destination: [x + edge, 0] } }))
    marks.addChild(new paper.Path.Line({ from: [x, area.top], to: [x, area.bottom], strokeColor: new paper.Color(0.23, 0.55, 0.96, 0.35), strokeWidth: 2, strokeScaling: false, insert: false }))
    if (t < 1) { requestAnimationFrame(step); return }
    cleansing = null; marks.remove(); finish()
  }
  requestAnimationFrame(step)
}
const cancelCleanse = () => { if (cleansing) { cleansing.cancel(); return true } if (studio?.cleansing) { studio.cleansing.cancel(); return true } return false }
const hasCleansed = () => { try { return !!localStorage.getItem(CLEANSED_KEY) } catch (_) { return false } }
function bringBackCleansed() {
  if (is3d) { studio?.bringBackCleansed(); return }
  let saved = null
  try { saved = localStorage.getItem(CLEANSED_KEY) } catch (_) { /* blocked */ }
  if (!saved) { say('There is no cleansed sheet to bring back.'); return }
  restore(saved); commit()
  say('The cleansed sheet is back.')
}

// ---- view: zoom and pan --------------------------------------------------------
function zoomAt(factor, viewPoint = view.center.subtract(view.bounds.topLeft).multiply(view.zoom)) {
  const before = view.viewToProject(viewPoint)
  view.zoom = Math.min(32, Math.max(0.05, view.zoom * factor))
  const after = view.viewToProject(viewPoint)
  view.center = view.center.add(before.subtract(after))
  refreshStatus()
}

// The area the view fits to: the scope, else the sheet, else (Infinite) the drawing.
function focusRect() {
  if (doc.scope) return scopeRect()
  if (doc.mode === 'sheet') return new paper.Rectangle(0, 0, SHEET.w, SHEET.h)
  return contentBounds() || new paper.Rectangle(0, 0, SHEET.w, SHEET.h)
}

let layout = null   // Lite or Full (layout.js)
function fitView() {
  const box = view.viewSize, r = focusRect(), m = layout ? layout.margins() : { x: 48, y: 48 }
  view.zoom = Math.min(32, Math.max(0.05, Math.min((box.width - m.x) / r.width, (box.height - m.y) / r.height)))
  view.center = r.center
  refreshStatus()
}

function actualSize() {
  view.zoom = 1
  view.center = focusRect().center
  refreshStatus()
}

// ---- canvas: Sheet or Infinite, and the scope ------------------------------------
function contentBounds() {
  let bounds = null
  for (const layer of leafLayers()) {
    if (!shown(layer)) continue
    for (const item of layer.children) bounds = bounds ? bounds.unite(item.bounds) : item.bounds.clone()
  }
  return bounds
}

const roundRect = r => {
  const x = Math.floor(r.x), y = Math.floor(r.y)
  return { x, y, w: Math.ceil(r.x + r.width) - x, h: Math.ceil(r.y + r.height) - y }
}

// What Copy, Copy SVG and Send take: the scope, else the sheet, else the drawing plus a margin.
function exportArea() {
  if (doc.scope) return { ...doc.scope }
  if (doc.mode === 'sheet') return { x: 0, y: 0, w: SHEET.w, h: SHEET.h }
  const b = contentBounds()
  return b ? roundRect(b.expand(80)) : { x: 0, y: 0, w: SHEET.w, h: SHEET.h }
}
const areaName = () => doc.scope ? 'the scope' : doc.mode === 'sheet' ? 'the sheet' : 'the drawing'

function refreshCanvas() {
  boardRect.visible = doc.mode === 'sheet'
  $('stageWrap').classList.toggle('infinite', doc.mode === 'infinite')
  $('modeSheet').setAttribute('aria-pressed', String(doc.mode === 'sheet'))
  $('modeInfinite').setAttribute('aria-pressed', String(doc.mode === 'infinite'))
  scopeMarks?.remove(); scopeMarks = null
  if (doc.scope) {
    const r = scopeRect()
    const shade = new paper.Path.Rectangle({ rectangle: [-1e5, -1e5, 2e5, 2e5], insert: false })
      .subtract(new paper.Path.Rectangle({ rectangle: r, insert: false }), { insert: false })
    shade.fillColor = new paper.Color(0.07, 0.07, 0.07, 0.62)
    const frame = new paper.Path.Rectangle({ rectangle: r, strokeColor: ACCENT, strokeWidth: 1.5,
      dashArray: [7, 4], strokeScaling: false, insert: false })
    scopeMarks = new paper.Group({ children: [shade, frame], insert: false })
    overlay.insertChild(0, scopeMarks)
  }
  const x = currentAxis()
  const [top, bottom] = doc.scope ? [doc.scope.y, doc.scope.y + doc.scope.h]
    : doc.mode === 'sheet' ? [-40, SHEET.h + 40] : [-1e5, 1e5]
  axisLine.firstSegment.point = new paper.Point(x, top)
  axisLine.lastSegment.point = new paper.Point(x, bottom)
  refreshStatus()
}

function setMode(mode) {
  if (doc.mode === mode) return
  doc.mode = mode
  refreshCanvas(); commit(); fitView()
  say(mode === 'infinite'
    ? 'Infinite canvas: draw anywhere. Copy and Send take the whole drawing, or the scope if you set one (S).'
    : 'Sheet: a 1200 × 1600 px page. Copy and Send take the sheet, or the scope if you set one (S).')
}

function clearScope() {
  if (!doc.scope) return
  doc.scope = null
  refreshCanvas(); commit()
  say('Scope cleared. Copy and Send take ' + areaName() + ' again.')
}

// ---- selection -------------------------------------------------------------------
let selection = []        // items selected by Move
let directPath = null     // path being edited by Direct Select

function clearSelection() {
  endSpineEdit()
  for (const it of selection) it.bounds.selected = false
  selection = []
  if (directPath) directPath.selected = false
  directPath = null
  project.deselectAll()
}

function select(items) {
  clearSelection()
  selection = items.filter(Boolean)
  for (const it of selection) it.bounds.selected = true
}

// Topmost item under a point, in visible, unlocked content layers.
function hitItem(point, options = {}) {
  const hit = project.hitTest(point, {
    fill: true, stroke: true, segments: !!options.segments, handles: !!options.handles,
    tolerance: 6 / view.zoom,
    match: res => {
      const layer = res.item.layer
      return layer && layer.data.content && layer.visible && !layer.locked && !fx.inPart(res.item)
    },
  })
  return hit
}

// The child of a layer that holds a hit item (a pasted SVG group moves as one).
function topItem(item) {
  while (item.parent && !(item.parent instanceof paper.Layer)) item = item.parent
  return item
}

// ---- stroke building (brush and eraser) ------------------------------------------
function eraserOptions(last) {
  const thinning = state.eraser.pressure ? 0.6 : 0       // (full pressure: exactly the Size)
  return { size: state.eraser.size / (1 + thinning), thinning, smoothing: 0.5, streamline: 0.3,
    simulatePressure: false, last }
}

// One stroke being drawn with a brush preset, by the Brush tool or Touchpad mode.
// `least`: how many samples before ink shows (Touchpad mode: 2, so a cursor that only touches down leaves no dot).
function strokeSession(layer, presetName, isPen, pressureOn = state.brush.pressure, least = 1) {
  const pts = [], settings = state.presets[presetName]
  const seed = Math.round(Math.random() * 1000)
  let live = null, liveTwins = []
  const dropLive = () => { live?.remove(); for (const t of liveTwins) t.remove(); live = null; liveTwins = [] }
  function render(last) {
    dropLive()
    if (pts.length < least) return
    const context = { color: state.color, isPen, last, pressureOn, seed }
    const drawn = steady(pts, settings.smoothing, view.zoom)
    const body = buildStroke(presetName, drawn, settings, context)
    if (!body) return
    const data = { kind: PRESETS[presetName].kind, uid: nextUid(), axis: currentAxis(), seed }
    if (last) { const spine = spineOf(presetName, drawn, settings, context); if (spine) data.spine = spine }
    // A brush with effects: the stroke wears them (grain once the pen lifts).
    if (settings.fx?.length) { data.fx = fx.copyFx(settings.fx); data.ink = state.color }
    const item = fx.dress(body, data, { draft: !last })
    layer.addChild(item)
    live = item
    liveTwins = addSymmetry(item)
  }
  return {
    get count() { return pts.length },
    get end() { const p = pts.at(-1); return p ? new paper.Point(p.x, p.y) : null },
    add(samples) {
      if (!samples.length) return
      for (const p of samples) pts.push(isPen ? { ...p, pressure: feelPressure(p.pressure, settings) } : p)
      render(false)
    },
    drop(n) { if (n > 0) pts.splice(-n) },        // Touchpad mode: take back a dash off the canvas
    cancel() { dropLive() },     // a second finger landed: no stroke
    finish() { render(true); return live !== null },
  }
}

// ---- tools -------------------------------------------------------------------------
// Each tool: { down(e), move(e), drag(e), up(e), cursor, key? }. `e.point` is in
// sheet coordinates, `e.pressure`, `e.isPen`, `e.alt`, `e.shift`, `e.viewPoint`;
// `e.samples` are the points since the last event, each with pressure, altitude, azimuth.

const tools = {}

// ---- straight lines with Shift (Brush, Touchpad mode, Eraser), as in Photoshop ---------
// Shift-click draws a straight line from where the last stroke ended. Shift-drag keeps
// the stroke on 45° steps (level, upright or diagonal), set by its first 6 px.
function lineSamples(from, to, pressure) {
  const n = Math.max(1, Math.ceil(from.getDistance(to) / 4))
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = from.add(to.subtract(from).multiply(i / n))
    return { x: p.x, y: p.y, pressure, altitude: Math.PI / 2, azimuth: null }
  })
}

function axisLock(origin) {
  let dir = null
  return samples => {
    if (!dir) {
      const far = samples.find(s => Math.hypot(s.x - origin.x, s.y - origin.y) > 6)
      if (!far) return []
      const step = Math.PI / 4, a = Math.round(Math.atan2(far.y - origin.y, far.x - origin.x) / step) * step
      dir = new paper.Point(Math.cos(a), Math.sin(a))
    }
    return samples.map(s => {
      const t = (s.x - origin.x) * dir.x + (s.y - origin.y) * dir.y
      return { ...s, x: origin.x + dir.x * t, y: origin.y + dir.y * t }
    })
  }
}

// A Shift press waits: a click joins the last stroke's end, a drag past 6 px locks the line.
const SHIFT_DRAG = 6

tools.brush = (() => {
  let session = null, lock = null, pending = null, lastEnd = null
  return {
    cursor: 'none',
    get lastEnd() { return lastEnd },
    down(e) {
      const layer = editableLayer(); if (!layer) return
      if (e.shift || state.straight) { pending = e; return }      // (Straight: the touch screen's Shift)
      session = strokeSession(layer, state.brush.preset, e.isPen)
      session.add(e.samples)
    },
    drag(e) {
      if (pending) {
        if (pending.point.getDistance(e.point) <= SHIFT_DRAG) return
        lock = axisLock(pending.point)
        session = strokeSession(activeLayer, state.brush.preset, pending.isPen)
        session.add(pending.samples.slice(0, 1)); pending = null
      }
      session?.add(lock ? lock(e.samples) : e.samples)
    },
    cancel() { session?.cancel(); session = null; pending = null; lock = null },
    up() {
      if (pending) {
        const p = pending; pending = null
        session = strokeSession(activeLayer, state.brush.preset, p.isPen)
        session.add(lastEnd ? lineSamples(lastEnd, p.point, p.pressure) : p.samples)
      }
      if (!session) return
      const end = session.end
      if (session.finish()) lastEnd = end
      session = null; lock = null
      commit()
    },
  }
})()

// Touchpad mode (Ctrl/Cmd+B, or N): the current brush draws whenever the cursor is on the
// canvas, no button held. A click switches between drawing and erasing (back and forth, 1.1.11);
// Enter freezes and resumes the ink; Esc freezes; holding D
// lifts it while held. A run of ink is one stroke: it ends at a freeze, when the pointer leaves
// the canvas, when the view pans or zooms, or after 5,000 points. Coming back onto the canvas,
// the ink starts once the cursor settles (a pause, or a drawing pace for a moment), so a quick
// pass to a toolbar draws nothing; and the fast dash at the end of a stroke that ran off the
// canvas is dropped. Steady: the ink follows the cursor on a short string, so finger wobble
// never reaches the line. With Erase on, hovering erases instead.
const SETTLE_SPEED = 0.8      // screen px per ms: slower than this is drawing pace
const SETTLE_MS = 100
tools.hover = (() => {
  let frozen = false, lifted = false, armed = false, session = null, lastEnd = null
  let erasing = false         // a run of hover erasing in progress
  let lazy = null, last = null, slowSince = null, viewKey = '', trail = []
  let string = null           // Steady's string, from the ink to the cursor
  const tp = () => state.touchpad
  const keyOfView = () => `${view.zoom.toFixed(5)},${view.center.x.toFixed(2)},${view.center.y.toFixed(2)}`
  function showString(from, to) {
    string?.remove(); string = null
    if (!from || !to || from.getDistance(to) < 0.5) return
    string = new paper.Path.Line({ from, to, strokeColor: ACCENT, strokeWidth: 1, dashArray: [3, 3], strokeScaling: false, insert: false })
    overlay.addChild(string)
  }
  function end(trim = false) {
    showString(null)
    lazy = null
    if (erasing) { erasing = false; tools.eraser.up(); return }
    if (!session) return
    if (trim) session.drop(dashLength())
    const at = session.end
    if (session.finish()) { lastEnd = at; commit() }      // (a single sample never shows: see `least`)
    session = null; trail = []
    show()
  }
  // How many of the last samples were the hand heading off the canvas: the fast run after the
  // last slow moment, at most 0.3 s.
  function dashLength() {
    const now = performance.now()
    let n = 0
    for (let i = trail.length - 1; i >= 0; i--) {
      const t = trail[i]
      if (now - t.time > 300 || t.speed < SETTLE_SPEED * 1.5) break
      n += t.count
    }
    return n
  }
  function show() {
    document.body.classList.toggle('drawing', !!(layout?.lite && (session || erasing)))
    renderOptions(); refreshRing()
  }
  function move(e) {
    if (state.tool !== 'hover') return
    if (frozen || lifted || spacePan || zoomHold || wheelOpen()) { end(); return }
    const now = performance.now()
    // A pan or zoom since the last sample: start a new stroke (never a line across the jump).
    const vk = keyOfView()
    if (vk !== viewKey) { end(); viewKey = vk; last = null }
    const speed = last ? e.viewPoint.getDistance(last.at) / Math.max(1, now - last.time) : 0
    const paused = last && now - last.time > 120
    last = { at: e.viewPoint, time: now }
    if (!armed) {
      if (tp().start === 'instant' || paused) armed = true
      else if (speed < SETTLE_SPEED) { slowSince ??= now; if (now - slowSince >= SETTLE_MS) armed = true }
      else slowSince = null
      if (!armed) return
    }
    if (tp().erase) {        // erasing as you go: cut every few dozen samples
      if (!erasing) { if (!editableLayer()) { freeze(); return } erasing = 1; tools.eraser.down({ ...e, shift: false }) }
      else { tools.eraser.drag(e); erasing += e.samples.length; if (erasing > 48) { erasing = false; tools.eraser.up() } }
      show(); return
    }
    if (!session) {
      const layer = editableLayer()
      if (!layer) { freeze(); return }
      session = strokeSession(layer, state.brush.preset, e.isPen, tp().pressure, 2)
      lazy = e.point
      show()
    }
    // Steady: each sample moves the ink point toward the cursor, `steady` screen px behind it.
    const L = tp().steady / view.zoom
    const out = []
    for (const p0 of e.samples) {
      const p = p0.pressure < 0.06 ? { ...p0, pressure: 0.5 } : p0     // a hovering stylus reads ~0
      const c = new paper.Point(p.x, p.y)
      if (!L) { out.push(p); continue }
      const d = c.getDistance(lazy)
      if (d <= L) continue
      lazy = lazy.add(c.subtract(lazy).multiply((d - L) / d))
      out.push({ ...p, x: lazy.x, y: lazy.y })
    }
    if (L) showString(lazy, e.point)
    if (!out.length) return
    session.add(out)
    trail.push({ time: now, speed, count: out.length })
    if (trail.length > 64) trail.shift()
    if (session.count > 5000) end()
  }
  // Shift-click: a straight line from where the ink last stopped.
  function straight(e) {
    const layer = editableLayer(); if (!layer || !lastEnd) return
    end()
    const line = strokeSession(layer, state.brush.preset, e.isPen, tp().pressure)
    line.add(lineSamples(lastEnd, e.point, e.isPen ? e.pressure : 0.5))
    if (line.finish()) commit()
    lastEnd = e.point
  }
  function freeze() { if (frozen) return; end(); frozen = true; show() }
  function resume() { if (!frozen) return; frozen = false; armed = true; slowSince = null; show() }
  return {
    cursor: 'none',
    get inking() { return !frozen && !lifted && armed },
    get status() { return frozen ? 'frozen' : lifted ? 'lifted' : 'drawing' },
    // Entering the mode: drawing, and armed the way a return to the canvas is.
    start() { frozen = false; lifted = false; armed = tp().start === 'instant'; slowSince = null; last = null; viewKey = keyOfView(); show() },
    toggle() { frozen ? resume() : freeze() },
    freeze, resume,
    // A click (a press of the touchpad) swaps drawing and erasing, and back again. Frozen, it
    // resumes in the other one.
    down(e) {
      if (e.shift && lastEnd) { straight(e); show(); return }
      end()
      tp().erase = !tp().erase
      if (frozen) resume()
      renderOptions(); refreshRing(); saveBrushes()
      say(tp().erase ? 'Touchpad mode: erasing. Click again to draw.' : 'Touchpad mode: drawing. Click again to erase.')
      show()
    },
    move, drag: move,
    lift() { if (lifted) return; end(); lifted = true; show() },
    drop() { if (!lifted) return; lifted = false; armed = true; show() },
    // A pan, zoom, the brush wheel: the current stroke ends; the next movement starts a new one.
    split() { end() },
    stop() { end(); frozen = false; lifted = false; armed = false; document.body.classList.remove('drawing') },
    leave() { end(tp().trim); armed = tp().start === 'instant'; slowSince = null; last = null },
  }
})()

tools.eraser = (() => {
  let points = null, preview = null, layer = null, isPen = false, target = null
  let pending = null, lock = null, lastEnd = null
  function shapeFor(last) {
    const pts = !isPen ? fullPressure(points)
      : isPen ? points.map(p => ({ ...p, pressure: feelPressure(p.pressure, state.eraser) })) : points
    return outlinePath(pts, eraserOptions(last))
  }
  function showPreview() {
    preview?.remove(); preview = null
    const s = shapeFor(false); if (!s) return
    const group = new paper.Group({ insert: false })
    group.addChild(s)
    for (const { item } of symImages(s)) group.addChild(item)
    group.fillColor = new paper.Color(1, 0.3, 0.3, 0.35)
    overlay.addChild(group)
    preview = group
  }
  const touches = (item, shape) => item instanceof paper.Raster ||
    (item.intersects ? item.intersects(shape) : true) || shape.contains(item.bounds.center)
  let skippedPicture = false
  const touched = new Set()     // strokes with effects whose body was cut
  function eraseWith(shape, container = layer) {
    for (const item of [...container.children]) {
      if (fx.partKind(item) || !item.bounds.intersects(shape.bounds)) continue
      if (state.eraser.mode === 'object') {
        if (touches(item, shape)) { unlinkTwin(item); item.remove() }
        continue
      }
      if (item instanceof paper.Group) { eraseWith(shape, item); continue }   // a pasted SVG: erase inside it
      if (item instanceof paper.Raster) { skippedPicture = true; continue }
      if (item instanceof paper.PathItem) eraseOne(item, shape)
    }
  }
  // Cuts one path: filled outlines lose the eraser's area; stroked lines are split.
  function eraseOne(item, shape) {
    if (!item.bounds.intersects(shape.bounds)) return
    const owner = fx.ownerOf(item); if (owner) touched.add(owner)
    unlinkTwin(topItem(item))
    delete topItem(item).data.spine   // a cut stroke is no longer the line it was drawn as
    if (item.fillColor && item.closed !== false) {
      const result = item.subtract(shape, { insert: false })
      if (!result || Math.abs(result.area) < 0.5) item.remove()
      else { result.data = { ...item.data }; item.replaceWith(result) }
    } else {
      eraseStroke(item, shape)
    }
  }
  // Path mode: the line under the first touch is the only one erased.
  function pathTarget(point) {
    const hit = hitItem(point)
    if (!hit || !(hit.item instanceof paper.PathItem)) return null
    const item = hit.item
    return item.parent instanceof paper.CompoundPath ? item.parent : item
  }
  // Cuts an open (stroked) path where the eraser crosses it and drops the pieces inside.
  function eraseStroke(path, shape) {
    if (path instanceof paper.CompoundPath) { if (path.intersects(shape)) path.remove(); return }
    const crossings = path.getIntersections(shape)
    if (!crossings.length) {
      if (shape.contains(path.getPointAt(path.length / 2))) path.remove()
      return
    }
    if (path.closed) {
      path.splitAt(crossings[0])   // opens a closed outline at the first crossing
      if (path.closed) return
      return eraseStroke(path, shape)
    }
    const offsets = crossings.map(c => c.offset).sort((a, b) => b - a)
    const pieces = [path]
    for (const offset of offsets) {
      const rest = path.splitAt(offset)
      if (rest) pieces.push(rest)
    }
    for (const piece of pieces) {
      if (piece.length < 0.5 || shape.contains(piece.getPointAt(piece.length / 2))) piece.remove()
      else piece.data = { ...piece.data, uid: nextUid() }
    }
  }
  return {
    cursor: 'none',
    cancel() { preview?.remove(); preview = null; points = null; pending = null; lock = null; target = null },
    down(e) {
      layer = editableLayer(); if (!layer) return
      isPen = e.isPen
      target = null
      if (state.eraser.mode === 'path') {
        target = pathTarget(e.point)
        if (!target) { say('Start on a line to erase part of it.'); layer = null; return }
      }
      if (e.shift || state.straight) { pending = e; return }
      points = e.samples.slice(); showPreview()
    },
    drag(e) {
      if (pending) {
        if (pending.point.getDistance(e.point) <= SHIFT_DRAG) return
        lock = axisLock(pending.point); points = pending.samples.slice(0, 1); pending = null
      }
      if (!points) return
      points.push(...(lock ? lock(e.samples) : e.samples)); showPreview()
    },
    up() {
      if (pending) {
        const p = pending; pending = null
        points = lastEnd ? lineSamples(lastEnd, p.point, p.pressure) : p.samples.slice()
      }
      lock = null
      if (!points) return
      lastEnd = new paper.Point(points.at(-1).x, points.at(-1).y)
      preview?.remove(); preview = null
      const shape = shapeFor(true)
      skippedPicture = false
      if (shape && target) {
        const twin = findByUid(topItem(target).data?.twin)
        eraseOne(target, shape)
        if (state.symmetry && state.sym.mode === 'centre' && twin) {
          const twinPath = twin instanceof paper.PathItem ? twin : null
          if (twinPath) eraseOne(twinPath, mirrored(shape, currentAxis()))
        }
      } else if (shape) {
        eraseWith(shape)
        for (const { item } of symImages(shape)) eraseWith(item)
      }
      for (const g of touched) {
        if (!g.isInserted()) continue
        if (fx.bodyItems(g).length) fx.refresh(g); else g.remove()
      }
      touched.clear()
      points = null; target = null
      if (snapshot() !== current) commit(); else refresh()     // (rubbing over nothing leaves no empty undo step)
      if (skippedPicture) say('Area erasing skips pictures. Switch the eraser to Object to remove one.')
    },
  }
})()

tools.pen = (() => {
  let path = null, twins = [], dragging = null, closing = false, layer = null
  const nearFirst = p => path && path.segments.length > 1 &&
    path.firstSegment.point.getDistance(p) < 8 / view.zoom
  function updateTwin() {
    for (const t of twins) t.remove(); twins = []
    if (path) for (const { item } of symImages(path)) { item.selected = false; overlay.addChild(item); twins.push(item) }
  }
  function updateRubber(p) {
    rubber.removeSegments()
    if (!path || !p) return
    const last = path.lastSegment
    rubber.add(new paper.Segment(last.point, null, last.handleOut), new paper.Segment(p))
  }
  function finish() {
    rubber.removeSegments()
    for (const t of twins) t.remove(); twins = []
    if (!path) return
    const done = path; path = null; dragging = null; closing = false
    done.selected = false
    if (done.segments.length < 2) { done.remove(); refresh(); return }
    done.data = { kind: 'pen', uid: nextUid(), axis: currentAxis() }
    addSymmetry(done)
    commit()
  }
  return {
    cursor: 'crosshair',
    finish,
    get drawing() { return !!path },
    // Backspace while drawing: take back the last point placed, as in Illustrator.
    undoPoint() {
      if (!path) return false
      if (path.segments.length <= 1) { path.remove(); path = null; dragging = null; updateRubber(null); updateTwin(); say('Path removed.'); return true }
      path.lastSegment.remove()
      updateRubber(null); updateTwin()
      return true
    },
    down(e) {
      if (!path) {
        layer = editableLayer(); if (!layer) return
        path = new paper.Path({ strokeColor: state.color, strokeWidth: state.pen.width,
          strokeCap: 'round', strokeJoin: 'round', fillColor: state.pen.fill ? state.color : null })
        layer.addChild(path)
        path.add(e.point)
        dragging = path.lastSegment
      } else if (nearFirst(e.point)) {
        path.closed = true
        closing = true
        dragging = path.firstSegment
      } else {
        path.add(e.point)
        dragging = path.lastSegment
      }
      path.selected = true
      updateRubber(null); updateTwin()
    },
    drag(e) {
      if (!dragging) return
      const v = e.point.subtract(dragging.point)
      if (closing) { dragging.handleIn = v.multiply(-1); if (!e.alt) dragging.handleOut = v }
      else { dragging.handleOut = v; if (!e.alt) dragging.handleIn = v.multiply(-1) }
      updateTwin()
    },
    up() { dragging = null; if (closing) finish() },
    move(e) {
      updateRubber(e.point)
      $('stage').style.cursor = nearFirst(e.point) ? 'cell' : 'crosshair'
    },
  }
})()
function finishPen() { tools.pen.finish() }
// Select all (Ctrl/Cmd+A): everything on visible, unlocked layers, picked with Move, as in
// Illustrator. Live Turn copies follow their original, so they aren't picked.
const selectable = () => leafLayers().filter(l => shown(l) && !lockedNow(l) && !l.data.turnCopy).flatMap(l => l.children.slice())
function selectAll() {
  if (is3d) { studio.selectAll(); return }
  finishPen(); if (ft.active) ftCommit(); if (turn.active) turn.apply()
  const items = selectable()
  if (!items.length) { say('Nothing to select.'); return }
  if (state.tool !== 'move') setTool('move')
  select(items); refresh()
  say(`Selected everything (${items.length}). Delete clears it with a Cleanse; T transforms it all.`)
}
const allSelected = () => { const all = selectable(); return selection.length > 1 && all.length === selection.length && all.every(it => selection.includes(it)) }

// Delete (the key, or 🗑 on a touch screen): the picked strokes, a picked point, or the scope.
// With everything selected (Ctrl/Cmd+A), Delete is a Cleanse: the sweep, and Bring back.
function removePicked() {
  if (ft.active) return
  if (state.tool === 'scope') { clearScope(); renderOptions(); return }
  if (state.tool === 'pen' && tools.pen.drawing) { tools.pen.undoPoint(); return }
  if (state.tool === 'move' && allSelected()) { cleanse({ items: selection.slice() }); return }
  if (tools.move.remove()) return
  if (state.tool === 'direct' && tools.direct.removePoint()) return
  tools.direct.remove()
}
const touchLite = () => !!layout?.touch && document.body.classList.contains('lite')


// ---- Direct Selection --------------------------------------------------------------------
// Drag points and handles. A brush stroke shows its spine (its few core points) instead
// of its outline's hundreds; dragging them draws the outline again in the same brush.
// With Symmetry on, a path that crosses the centre line keeps its two halves mirrored.
let spineEdit = null      // { item, proxy }: the brush stroke whose spine is showing

function endSpineEdit() { spineEdit?.proxy.remove(); spineEdit = null }

function showSpine(item) {
  endSpineEdit()
  const proxy = spinePath(item.data.spine)
  Object.assign(proxy, { strokeColor: ACCENT, strokeWidth: 1, strokeScaling: false })
  overlay.addChild(proxy)
  proxy.selected = true
  spineEdit = { item, proxy }
}

const colorOf = item => fx.isFx(item) ? fx.inkOf(item) : (item.fillColor || item.strokeColor)?.toCSS(true) || state.color

// Draws a stroke's outline again from a changed spine; returns the new item.
function rebuildStroke(item, spine) {
  const body = strokeFromSpine(spine, colorOf(item))
  if (!body) return item
  const fresh = fx.dress(body, { ...item.data, spine }, { draft: true })
  item.replaceWith(fresh)
  if (fresh.data.twin) syncTwin(fresh)
  return fresh
}

const pathPoints = item => item instanceof paper.Path ? item.segments.length
  : (item.getItems?.({ class: paper.Path, match: p => !fx.inPart(p) }) || []).reduce((n, p) => n + p.segments.length, 0)

tools.direct = (() => {
  let target = null, kind = null, segment = null, last = null, moved = false
  let partner = null      // { seg, flip, self }: the mirror point in the same path (Symmetry)
  let picked = null       // the point last clicked: Delete removes just it
  const mv = v => new paper.Point(-v.x, v.y)

  // The point closest to `seg`'s reflection in the same path, within 4 px. A point on
  // the axis is its own partner (it stays on the axis).
  function findPartner(path, seg, axis) {
    if (Math.abs(seg.point.x - axis) <= 1) return { seg, self: true }
    const want = new paper.Point(2 * axis - seg.point.x, seg.point.y)
    let best = null, bestD = Math.max(4, 4 / view.zoom)
    for (const sg of path.segments) { const d = sg.point.getDistance(want); if (d <= bestD) { best = sg; bestD = d } }
    if (!best) return null
    // Traced the other way round, the partner's handle-in mirrors this point's handle-out.
    const flipped = best.handleIn.getDistance(mv(seg.handleOut)) + best.handleOut.getDistance(mv(seg.handleIn))
    const same = best.handleIn.getDistance(mv(seg.handleIn)) + best.handleOut.getDistance(mv(seg.handleOut))
    return { seg: best, flip: flipped <= same }
  }

  function mirrorPartner(own) {
    const axis = currentAxis(), s = segment, { seg: p, flip, self } = partner
    if (self) {
      s.point = new paper.Point(axis, s.point.y)
      if (own === 'handleOut') s.handleIn = mv(s.handleOut)
      if (own === 'handleIn') s.handleOut = mv(s.handleIn)
      return
    }
    p.point = new paper.Point(2 * axis - s.point.x, s.point.y)
    p.handleIn = mv(flip ? s.handleOut : s.handleIn)
    p.handleOut = mv(flip ? s.handleIn : s.handleOut)
  }

  // Starts a drag on `path` (a content path, or a stroke's spine) from a hit test result.
  function pick(path, hit, e) {
    target = path; last = e.point
    kind = hit.type === 'segment' ? 'point' : hit.type === 'handle-in' || hit.type === 'handle-out' ? hit.type : 'path'
    const owner = spineEdit && path === spineEdit.proxy ? spineEdit.item : topItem(path)
    if (kind === 'path') {
      picked = null
      if (spineEdit && path === spineEdit.proxy) target = spineEdit.item   // drag the line: move the stroke
      else path.selected = true
      return
    }
    segment = picked = hit.segment
    if (!spineEdit || path !== spineEdit.proxy) path.selected = false
    for (const sg of path.segments) sg.selected = false
    segment.selected = true
    if (spineEdit && path === spineEdit.proxy) path.selected = true
    const centreSym = state.symmetry && state.sym.mode === 'centre'
    partner = centreSym && !owner.data.twin ? findPartner(path, segment, currentAxis()) : null
    if (centreSym && !owner.data.twin && !partner) say('Symmetry: this point has no mirror partner in its path, so only it moves.')
  }

  return {
    cursor: 'default',
    down(e) {
      target = null; segment = null; kind = null; moved = false; partner = null
      if (spineEdit) {
        const hit = spineEdit.proxy.hitTest(e.point, { segments: true, handles: true, stroke: true, tolerance: 6 / view.zoom })
        if (hit) { pick(spineEdit.proxy, hit, e); renderOptions(); return }
      }
      const hit = hitItem(e.point, { segments: true, handles: true })
      if (directPath) directPath.selected = false
      picked = null
      const owner = hit && topItem(hit.item)
      if (owner?.data?.spine) {           // a brush stroke: show its core points; a drag moves it
        showSpine(owner); directPath = owner; target = owner; kind = 'path'; last = e.point
        renderOptions(); return
      }
      endSpineEdit()
      if (!hit || !(hit.item instanceof paper.Path)) { directPath = null; renderOptions(); return }
      directPath = hit.item
      pick(hit.item, hit, e)
      renderOptions()
    },
    drag(e) {
      if (!target) return
      const delta = e.point.subtract(last); last = e.point; moved = true
      let own = null
      if (kind === 'path') {
        target.position = target.position.add(delta)
        if (spineEdit && target === spineEdit.item) spineEdit.proxy.position = spineEdit.proxy.position.add(delta)
      } else if (kind === 'point') segment.point = segment.point.add(delta)
      else {
        own = kind === 'handle-in' ? 'handleIn' : 'handleOut'
        const other = kind === 'handle-in' ? 'handleOut' : 'handleIn'
        segment[own] = segment[own].add(delta)
        if (!e.alt && !segment[other].isZero()) {
          segment[other] = segment[own].normalize(-segment[other].length)
        }
      }
      if (partner && kind !== 'path') mirrorPartner(own)
      if (spineEdit && target === spineEdit.proxy) {
        spineEdit.item = rebuildStroke(spineEdit.item, spineFromPath(spineEdit.item.data.spine, spineEdit.proxy))
        directPath = spineEdit.item
      } else {
        const owner = topItem(target)
        if (fx.isFx(owner)) fx.refresh(owner, { draft: true })
        if (owner.data.twin) syncTwin(owner)
      }
    },
    up() { if (target && moved) commit(); target = null },
    // Topstitch beside the selected path, `distance` away on one side.
    stitchAlongPath() {
      if (!directPath) return
      const base0 = spineEdit && spineEdit.item === directPath ? spineEdit.proxy : directPath
      if (!(base0 instanceof paper.Path)) { say('Pick a single line or a pen path to stitch along.'); return }
      const s = state.presets.stitch, sp = state.stitchPath
      const base = sp.distance > 0 ? offsetPath(base0, sp.side * sp.distance) : base0.clone({ insert: false })
      const item = stitchAlong(base, s, state.color)
      if (!item) return
      item.data = { kind: 'stitch', uid: nextUid(), axis: currentAxis() }
      item.insertAbove(topItem(directPath))
      addSymmetry(item)
      commit()
      say('Topstitch added along the path. Change stitch settings under Brush → Topstitch.')
    },
    // Delete with a point picked: remove just that point (a path keeps at least 2, closed 3).
    removePoint() {
      const path = picked?.path
      if (!path || !(path === directPath || (spineEdit && path === spineEdit.proxy))) return false
      if (path.segments.length <= (path.closed ? 3 : 2)) return false
      const index = picked.index
      picked.remove(); picked = null
      if (spineEdit && path === spineEdit.proxy) {
        const spine = spineEdit.item.data.spine
        spineEdit.item = rebuildStroke(spineEdit.item, spineFromPath(spine, path, spine.w.filter((_, j) => j !== index)))
        directPath = spineEdit.item
      } else {
        const owner = topItem(path)
        if (fx.isFx(owner)) fx.refresh(owner)
        if (owner.data.twin) syncTwin(owner)
      }
      commit(); renderOptions(); say('Point removed.')
      return true
    },
    remove() {
      if (!directPath) return false
      const owner = topItem(directPath)
      endSpineEdit()
      unlinkTwin(owner); owner.remove(); directPath = null; commit(); return true
    },
    // Fewer points on any path (pen paths, pasted SVG, strokes from before spines).
    simplify(tolerance) {
      if (!directPath) return
      const owner = topItem(directPath)
      const paths = owner instanceof paper.Path ? [owner]
        : owner instanceof paper.CompoundPath || owner instanceof paper.Group ? owner.getItems({ class: paper.Path }) : []
      const before = pathPoints(owner)
      for (const p of paths) if (p.segments.length > 3 && !fx.inPart(p)) p.simplify(tolerance)
      if (fx.isFx(owner)) fx.refresh(owner)
      if (owner.data.twin) syncTwin(owner)
      commit(); renderOptions()
      say(`Simplified: ${before} points → ${pathPoints(owner)}.`)
    },
    // Stroke Width for a brush stroke: scales its whole width profile.
    setWidth(k, done) {
      if (!spineEdit) return
      spineEdit.item = rebuildStroke(spineEdit.item, { ...spineEdit.item.data.spine, k })
      directPath = spineEdit.item
      if (done) commit()
    },
  }
})()

// The items drawn together with symmetry's copies (Follow, Around, Angled), or just the item.
function setOf(item) {
  const id = item.data?.symSet
  if (!id) return [item]
  return leafLayers().flatMap(l => l.children.filter(c => c.data?.symSet === id))
}

tools.move = (() => {
  let last = null, moved = false
  function twinsOf(items) {
    const set = new Set(items)
    return items.map(it => findByUid(it.data.twin)).filter(t => t && !set.has(t))
  }
  function shift(items, delta) {
    for (const it of items) it.position = it.position.add(delta)
    for (const t of twinsOf(items)) t.position = t.position.add(new paper.Point(-delta.x, delta.y))
  }
  return {
    cursor: 'default',
    down(e) {
      const hit = hitItem(e.point)
      moved = false; last = e.point
      if (!hit) { clearSelection(); refresh(); return }
      const item = topItem(hit.item)
      const set = setOf(item)       // (a stroke drawn with Follow, Around or Angled comes with its copies)
      if (e.shift) select(selection.includes(item) ? selection.filter(i => !set.includes(i)) : [...selection, ...set.filter(i => !selection.includes(i))])
      else if (!selection.includes(item)) select(set)
      refresh()
    },
    drag(e) {
      if (!selection.length) return
      const delta = e.point.subtract(last); last = e.point; moved = true
      shift(selection, delta)
    },
    up() { if (moved) commit() },
    nudge(dx, dy) { if (!selection.length) return false; shift(selection, new paper.Point(dx, dy)); commit(); return true },
    remove() {
      if (!selection.length) return false
      for (const it of selection) { unlinkTwin(it); it.remove() }
      selection = []; commit(); return true
    },
  }
})()

// ---- Paint Bucket (G), as in Photoshop: a click floods the area of like colour. Tolerance,
// Contiguous, All Layers, Opacity and Mode work as there; Alt-click picks a colour. The fill is
// a vector shape on the active layer: behind the line art on empty space (so lines stay crisp
// on top), or just above what you click on (to recolour it).
const BUCKET_MODES = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten']]
function bucketPixels(area, scale, layers, white) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(area.width * scale)); c.height = Math.max(1, Math.round(area.height * scale))
  const g = c.getContext('2d', { willReadFrequently: true })
  if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
  for (const layer of layers) {
    if (!layer.children.length) continue
    const group = new paper.Group({ children: layer.children.map(i => i.clone({ insert: false })), insert: false })
    const raster = group.rasterize({ resolution: 72 * scale, insert: false }), b = raster.bounds
    g.globalAlpha = white ? layer.opacity * (groupOf(layer)?.opacity ?? 1) : 1
    g.drawImage(raster.canvas, (b.x - area.x) * scale, (b.y - area.y) * scale, b.width * scale, b.height * scale)
    group.remove()
  }
  return g.getImageData(0, 0, c.width, c.height)
}
function bucketFill(point) {
  const layer = editableLayer(); if (!layer) return
  const o = state.bucket
  let area = doc.mode === 'sheet' ? new paper.Rectangle(0, 0, SHEET.w, SHEET.h) : view.bounds.clone()
  if (doc.mode !== 'sheet') for (const l of leafLayers()) if (shown(l) && l.children.length) area = area.unite(l.bounds)
  if (!area.contains(point)) { say('Click on the sheet to fill.'); return }
  const scale = Math.min(2, Math.sqrt(8e6 / (area.width * area.height)))
  const img = bucketPixels(area, scale, o.allLayers ? leafLayers().filter(shown) : [layer], o.allLayers)
  const { width: w, height: h } = img
  const x = Math.min(w - 1, Math.floor((point.x - area.x) * scale)), y = Math.min(h - 1, Math.floor((point.y - area.y) * scale))
  let mask = floodMask(img.data, w, h, x, y, o.tolerance, o.contiguous)
  for (let i = 0; i < Math.max(1, Math.round(scale)); i++) mask = growMask(mask, w, h)
  const loops = traceMask(mask, w, h, 0.9)
  if (!loops.length) return
  const path = new paper.CompoundPath({ insert: false, children: loops.map(l => new paper.Path({ insert: false, closed: true,
    segments: l.map(([px, py]) => [Math.round((area.x + px / scale) * 100) / 100, Math.round((area.y + py / scale) * 100) / 100]) })) })
  path.fillColor = state.color
  path.opacity = o.opacity / 100
  path.blendMode = o.mode
  path.data = { kind: 'fill', uid: nextUid(), axis: currentAxis() }
  const hit = layer.hitTest(point, { fill: true, stroke: true, tolerance: 0 })
  let under = hit?.item
  while (under && under.parent !== layer) under = under.parent
  if (under) {
    path.insertAbove(under)
    // Filling a fill again replaces it, rather than stacking one on the other.
    const a = under.bounds, b = path.bounds
    if (under.data.kind === 'fill' && o.opacity === 100 && o.mode === 'normal' &&
      Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 && Math.abs(a.width - b.width) < 5 && Math.abs(a.height - b.height) < 5) under.remove()
  } else layer.insertChild(0, path)
  commit()
}
tools.bucket = {
  cursor: `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M9 3l10 10-7 7a2 2 0 0 1-3 0l-6-6a2 2 0 0 1 0-3z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/><path d="M4 12h14" stroke="#000" stroke-width="1.5"/><path d="M20 15s2.5 3 2.5 4.6a2.5 2.5 0 0 1-5 0C17.500 18 20 15 20 15z" fill="#000" stroke="#fff"/></svg>')}") 20 21, crosshair`,
  down(e) {
    if (e.alt) { this.at = null; tools.eyedropper.down(e); return }       // Alt-click picks a colour, as in Photoshop
    this.at = e.point
  },
  // Filled on release, so a second finger (a pinch or pan) can still call it off.
  up() { if (this.at) bucketFill(this.at); this.at = null },
  cancel() { this.at = null },
}

tools.eyedropper = {
  cursor: 'copy',
  down(e) {
    const hit = hitItem(e.point)
    if (!hit) { setColor('#ffffff'); return }
    const item = hit.item
    if (item instanceof paper.Raster) {
      const local = item.globalToLocal(e.point).add(new paper.Point(item.width / 2, item.height / 2))
      setColor(item.getPixel(local).toCSS(true))
    } else {
      const c = (hit.type === 'stroke' ? item.strokeColor : item.fillColor) || item.strokeColor || item.fillColor
      if (c) setColor(c.toCSS(true))
    }
  },
}

tools.hand = (() => {
  let lastView = null
  return {
    cursor: 'grab',
    down(e) { lastView = e.viewPoint; $('stage').style.cursor = 'grabbing' },
    drag(e) {
      if (!lastView) return
      const d = e.viewPoint.subtract(lastView).divide(view.zoom)
      view.center = view.center.subtract(d); lastView = e.viewPoint
    },
    up() { lastView = null; $('stage').style.cursor = 'grab' },
  }
})()

tools.scope = (() => {
  let from = null, before = null, moving = false, last = null
  return {
    cursor: 'crosshair',
    down(e) {
      before = doc.scope ? { ...doc.scope } : null
      if (doc.scope && scopeRect().contains(e.point)) { moving = true; last = e.point }
      else from = e.point
    },
    drag(e) {
      if (moving) {
        const d = e.point.subtract(last); last = e.point
        doc.scope = { ...doc.scope, x: doc.scope.x + d.x, y: doc.scope.y + d.y }
      } else if (from) {
        doc.scope = roundRect(new paper.Rectangle(from, e.point))
      }
      refreshCanvas()
    },
    up() {
      const drew = !!from
      if (drew && doc.scope && (doc.scope.w < 8 || doc.scope.h < 8)) doc.scope = before
      if (moving && doc.scope) doc.scope = roundRect(scopeRect())
      from = null; moving = false
      refreshCanvas()
      if (JSON.stringify(before) === JSON.stringify(doc.scope)) return
      commit()
      if (drew) { fitView(); say(`Scoped to ${doc.scope.w} × ${doc.scope.h} px. Copy and Send now take only this area.`) }
      renderOptions()
    },
  }
})()

// ---- zoom by moving up and down -------------------------------------------------------------
// Hold Z with any tool and move the pointer up (in) or down (out), no button needed; release Z
// to carry on. A quick tap of Z picks the Zoom tool, which zooms the same way when you drag.
// The spot under the pointer when you start stays put.
const scrubZoom = (from, dy) => zoomAt(from.zoom * 2 ** (-dy / 150) / view.zoom, from.at)

tools.zoom = (() => {
  let from = null, moved = false
  return {
    cursor: 'zoom-in',
    down(e) { from = { y: e.viewPoint.y, at: e.viewPoint, zoom: view.zoom, alt: e.alt }; moved = false },
    drag(e) {
      if (!from) return
      const dy = e.viewPoint.y - from.y
      if (Math.abs(dy) > 3) moved = true
      if (moved) scrubZoom(from, dy)
    },
    up() { if (from && !moved) zoomAt(from.alt ? 0.5 : 2, from.at); from = null },
  }
})()

let zoomHold = null           // { at, y (screen), zoom, moved } while Z is held
let lastViewPoint = null      // where the pointer last was over the canvas
let lastClientY = null

function zoomHoldStart() {
  const at = lastViewPoint || new paper.Point(stage.clientWidth / 2, stage.clientHeight / 2)
  zoomHold = { at, y: lastViewPoint ? lastClientY : null, zoom: view.zoom, moved: false }
  if (state.tool === 'hover') tools.hover.lift()
  cursorRing.visible = cursorRing2.visible = false
  stage.style.cursor = 'zoom-in'
}

// Followed across the whole window, so a long move keeps zooming past the canvas's edge.
function zoomHoldMove(clientY) {
  const z = zoomHold
  if (z.y === null) { z.y = clientY; return }
  const dy = clientY - z.y
  if (Math.abs(dy) > 3) z.moved = true
  if (z.moved) scrubZoom(z, dy)
}

function zoomHoldEnd() {
  const z = zoomHold; if (!z) return
  zoomHold = null
  if (state.tool === 'hover') tools.hover.drop()
  refreshCursor()
  if (!z.moved) setTool('zoom')             // a tap: the Zoom tool, as before
  else say(`Zoom ${Math.round(view.zoom * 100)}%. Hold Z and move up or down to zoom again.`)
}
addEventListener('blur', () => { if (zoomHold) { zoomHold.moved = true; zoomHoldEnd() } })
addEventListener('pointermove', ev => { if (zoomHold && !pointerDown && !is3d) zoomHoldMove(ev.clientY) })

const TOOL_LIST = [
  { id: 'move', key: 'v', name: 'Move', hint: 'Click to select, Shift-click to add, drag to move. Arrows nudge, Delete removes. T (or Ctrl/Cmd+T): Free Transform.' },
  { id: 'direct', key: 'a', name: 'Direct Selection', hint: 'Drag points or curve handles; a brush stroke shows its core points. Alt-drag a handle for a corner. Delete removes the point (or the path). T: Free Transform.' },
  { id: 'pen', key: 'p', name: 'Pen', hint: 'Click for corners, drag for curves (Alt for a one-sided handle). Click the first point to close; Backspace takes back a point; Enter or Esc to finish.' },
  { id: 'brush', key: 'b', name: 'Brush', hint: 'Shift-click: a straight line from the last stroke. Shift-drag: straight. Alt + right-drag: arrows, → ← size, ↑ ↓ Smoothing, ↗ ↙ opacity (one at a time). 1/2 and [ ] also size, 3/4 Smoothing.' },
  { id: 'hover', key: 'n', name: 'Touchpad mode', hint: 'Ctrl/Cmd+B or N: your brush draws whenever the cursor is on the canvas, no button held. A click switches to erasing and back. Enter freezes and resumes; Esc freezes. E erases, B draws. Hold D to lift, Space to pan, Z to zoom. Shift-click: a straight line from where the ink stopped.' },
  { id: 'eraser', key: 'e', name: 'Eraser', hint: 'Area cuts strokes and shapes; Path erases only the line you start on; Object removes whatever you touch. Shift: straight. Alt + right-drag: size.' },
  { id: 'bucket', key: 'g', name: 'Paint Bucket', hint: 'Click to fill the area of like colour with your colour. Alt-click picks a colour. Tolerance widens what counts as like; Contiguous fills only the joined area; All Layers reads every visible layer.' },
  { id: 'eyedropper', key: 'i', name: 'Eyedropper', hint: 'Click a line, shape or picture to take its colour.' },
  { id: 'hand', key: 'h', name: 'Hand', hint: 'Drag to pan. Hold Space with any tool to pan.' },
  { id: 'scope', key: 's', name: 'Scope', hint: 'Drag to frame an area: Copy, Copy SVG and Send take only what is inside. Drag inside to move it. X or Delete clears it; Shift+X clears it from any tool.' },
  { id: 'zoom', key: 'z', name: 'Zoom', hint: 'Click to zoom in, Alt-click to zoom out, or drag up or down. With any tool, hold Z and move up or down. Ctrl/Cmd + scroll or pinch also zooms.' },
]

function setTool(id) {
  if (ft.active) ftCommit()
  if (turn.active) turn.apply()
  if (state.tool === 'pen' && id !== 'pen') finishPen()
  if (state.tool === 'hover' && id !== 'hover') tools.hover.stop()
  const starting = id === 'hover' && state.tool !== 'hover'
  if (starting) state.touchpad.erase = state.tool === 'eraser'      // from the Eraser, it erases
  if (id !== 'move' && id !== 'direct') clearSelection()
  if (id !== 'direct') endSpineEdit()
  state.tool = id
  rubber.removeSegments()
  if (starting) tools.hover.start()
  document.body.classList.toggle('touchpad', id === 'hover')
  refreshCursor()
  renderTools(); renderOptions()
}

// Touchpad mode on and off (Ctrl/Cmd+B, N). On from the Eraser, it erases; off, it goes back
// to the Brush (or the Eraser).
function toggleTouchpad() {
  if (is3d) return
  if (state.tool === 'hover') { setTool(state.touchpad.erase ? 'eraser' : 'brush'); say('Touchpad mode off.'); return }
  setTool('hover')
  say(`Touchpad mode: your ${state.touchpad.erase ? 'eraser erases' : 'brush draws'} wherever the cursor is on the canvas. A click switches to erasing and back; Enter freezes; Ctrl/Cmd+B or N turns it off.`)
}

// ---- pointer input -----------------------------------------------------------------
const stage = $('stage')
// The Turn (turn.js): turned, layered copies (Shift+T)
const turn = createTurn({ paper, fx, nextUid, findByUid, overlay, view, ACCENT, say, commit, refresh, renderOptions, fitView, editableLayer, stage,
  selection: () => selection.slice(), scope: () => doc.scope ? { ...doc.scope } : null, contentLayers,
  above: layer => groupOf(layer) || layer })
let pointerDown = false
let spacePan = false
let panFrom = null
const capture = ev => { try { stage.setPointerCapture(ev.pointerId) } catch (_) { /* pointer already gone */ } }

// Pen tilt: altitude (π/2 upright) and azimuth (direction of lean, null if upright).
function tiltOf(s, isPen) {
  if (!isPen) return { altitude: Math.PI / 2, azimuth: null }
  const tx = (s.tiltX || 0) * Math.PI / 180, ty = (s.tiltY || 0) * Math.PI / 180
  const altitude = s.altitudeAngle ?? Math.PI / 2 - Math.atan(Math.hypot(Math.tan(tx), Math.tan(ty)))
  const leaning = altitude < Math.PI / 2 - 0.02
  const azimuth = !leaning ? null : s.azimuthAngle ?? Math.atan2(Math.tan(ty), Math.tan(tx))
  return { altitude, azimuth }
}

function toEvent(ev, samples) {
  const viewPoint = new paper.Point(ev.offsetX, ev.offsetY)
  const isPen = ev.pointerType === 'pen'
  if (isPen && !state.penSeen) { state.penSeen = true; saveBrushes(); setTimeout(renderOptions, 0) }
  const pressure = isPen ? Math.max(0.05, ev.pressure) : 0.5
  const pts = (samples && samples.length ? samples : [ev]).map(s => {
    const v = view.viewToProject(new paper.Point(s.offsetX, s.offsetY))
    const { altitude, azimuth } = tiltOf(s, isPen)
    return { x: v.x, y: v.y, pressure: isPen ? Math.max(0.05, s.pressure) : 0.5, altitude, azimuth }
  })
  const { altitude, azimuth } = tiltOf(ev, isPen)
  return { point: view.viewToProject(viewPoint), viewPoint, isPen, pressure, altitude, azimuth, samples: pts,
    alt: ev.altKey, shift: ev.shiftKey, buttons: ev.buttons }
}

// ---- the brush wheel (wheel.js): hold Q, or right-click and hold on the canvas ---------------
// Fixed places, clockwise from the top; your own brushes follow on the next page.
const WHEEL_ORDER = ['fineliner', 'pencil', 'marker', 'stitch', 'glowpen', 'shadowmarker', 'grainpencil', 'neon', 'spray', 'echobrush', 'eraser', 'round']
const wheelPreviews = new Map()
// A short S-stroke drawn by the brush itself (effects and all) in the current colour.
function wheelPreview(id) {
  const settings = id === 'eraser' ? state.eraser : state.presets[id]
  const key = `${id}|${state.color}|${JSON.stringify(settings)}`
  if (wheelPreviews.has(key)) return wheelPreviews.get(key)
  let url = null
  try {
    const pts = []
    for (let i = 0; i <= 40; i++) pts.push({ x: 10 + i * 2.2, y: 30 + Math.sin(i / 6.5) * 11, pressure: 0.35 + 0.5 * Math.sin(i / 40 * Math.PI), altitude: Math.PI / 2, azimuth: null })
    let item
    if (id === 'eraser') {
      item = new paper.Path({ segments: pts.map(p => [p.x, p.y]), strokeColor: '#b9b9b9', strokeWidth: 8, strokeCap: 'round', dashArray: [2, 5], insert: false })
    } else {
      const s = { ...settings }
      if ('size' in s) s.size = Math.min(s.size, baseOf(id) === 'round' && s.fx?.some(e => e.type === 'grain' && e.spread) ? 12 : 8)
      const body = buildStroke(id, pts, s, { color: state.color, isPen: false, last: true, pressureOn: true, seed: 7 })
      item = s.fx?.length ? fx.dress(body, { fx: fx.copyFx(s.fx), ink: state.color, seed: 7 }) : body
    }
    if (item) url = item.rasterize({ resolution: 72 * 3, insert: false }).canvas.toDataURL()
  } catch (_) { /* a preview is a nicety */ }
  if (wheelPreviews.size > 80) wheelPreviews.clear()
  wheelPreviews.set(key, url)
  return url
}
function wheelItems() {
  const named = id => ({ id, name: id === 'eraser' ? 'Eraser' : PRESETS[id].name })
  return [...WHEEL_ORDER.filter(id => id === 'eraser' || PRESETS[id]), ...Object.keys(PRESETS).filter(id => !WHEEL_ORDER.includes(id))].map(named)
}
function wheelChoose(id) {
  const name = id === 'eraser' ? 'Eraser' : PRESETS[id].name
  if (state.tool === 'hover') {                     // Touchpad mode stays on: draw or erase with the pick
    tools.hover.split()
    state.touchpad.erase = id === 'eraser'
    if (id !== 'eraser') state.brush.preset = id
    renderOptions()
  } else if (id === 'eraser') setTool('eraser')
  else { state.brush.preset = id; setTool('brush') }
  refreshRing(); fxPanel?.render(); saveBrushes()
  say(`${name}.`)
}
const wheelCurrent = () => (state.tool === 'eraser' || (state.tool === 'hover' && state.touchpad.erase)) ? 'eraser' : state.brush.preset
const wheel = createWheel({ items: wheelItems, current: wheelCurrent, choose: wheelChoose, preview: wheelPreview,
  onOpen: () => { if (state.tool === 'hover') tools.hover.split(); cursorRing.visible = cursorRing2.visible = false } })
const wheelOpen = () => wheel.isOpen
let lastClient = { x: innerWidth / 2, y: innerHeight / 2 }
addEventListener('pointermove', ev => { lastClient = { x: ev.clientX, y: ev.clientY } }, true)
let wheelKey = null          // { time, x, y } while Q is held
let wheelRight = false       // opened by holding the right button on the canvas

// While Free Transform is on, the pointer works its box whatever the tool.
const activeTool = () => ft.active ? ftTool : turn.active ? turn.tool : tools[state.tool]

// ---- pen arrows on the canvas: Alt + right-drag, as in Photoshop (1.1.11 arrows)
// Alt + right button or the pen's side button (Ctrl+Option-drag on a Mac, Alt+Shift-drag on a
// trackpad). Arrows appear round the pen tip at once, each named with its value: → ← width, evenly both ways (the
// Fineliner's nib, Topstitch's weight), ↑ ↓ Smoothing, ↗ ↙ opacity. The first few pixels of
// movement pick ONE, kept until you let go, so a drifting hand never changes two at once; that
// arrow lights and a sample shows the line you'll get. Nothing is drawn; Esc puts the old values back.
const sizeDrag = { on: false }
const arrows = createArrows()
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const SIZE_LIMITS = { round: [1, 300], pencil: [1, 40], marker: [2, 80] }
const AXIS_PICK = 10                     // px of movement before a direction is chosen

const sizeDragWanted = ev => ['brush', 'hover', 'eraser'].includes(state.tool) && !ft.active && ev.altKey &&
  (ev.button === 2 || (ev.buttons & 2) === 2 || ev.ctrlKey || ev.shiftKey)

const erasingNow = () => state.tool === 'eraser' || (state.tool === 'hover' && state.touchpad.erase)
function sizeKnob() {
  const eraser = erasingNow()
  const name = eraser ? 'eraser' : state.brush.preset
  const s = eraser ? state.eraser : state.presets[name], start = { ...s }
  const base = eraser ? 'eraser' : baseOf(name)
  const knobs = {}                       // dx > 0: right; dy > 0: the pointer went up
  if (base === 'fineliner') {
    knobs.h = { label: () => `Nib ${s.nib} mm`, set(dx) {
      const i = NIBS.findIndex(([n]) => n === start.nib)
      s.nib = NIBS[clamp(i + Math.round(dx / 40), 0, NIBS.length - 1)][0]
    } }
  } else if (base === 'stitch') {
    knobs.h = { label: () => `Weight ${s.weight} px`, set(dx) { s.weight = clamp(Math.round((start.weight + reach(dx) / 80) * 10) / 10, 0.5, 4) } }
  } else {
    // As in Photoshop, the same both ways: going back left takes off exactly what going right
    // added. It speeds up the further you go (reach), so a small move is a fine change and one
    // longer drag reaches the largest size.
    const [lo, hi] = SIZE_LIMITS[base] || [1, 300]
    knobs.h = { label: () => `${eraser ? 'Eraser' : 'Size'} ${s.size} px`, set(dx) { s.size = clamp(Math.round(start.size + reach(dx) / view.zoom), lo, hi) } }
    if (!eraser && 'opacity' in s) knobs.d = { label: () => `Opacity ${s.opacity} %`, set(dx, dy) { s.opacity = clamp(Math.round(start.opacity + (dx + dy) / Math.SQRT2 / 2), base === 'marker' ? 10 : 5, 100) } }
  }
  if (!eraser && 'smoothing' in s) knobs.v = { label: () => `Smoothing ${s.smoothing} %`, set(dx, dy) { s.smoothing = clamp(Math.round(start.smoothing + dy / 2), 0, 100) } }
  let axis = null
  return {
    get axis() { return axis },
    eraser, name,
    apply(dx, dy) {
      if (!axis) { if (Math.hypot(dx, dy) < AXIS_PICK) return; axis = arrowAxis(dx, dy, knobs) }
      knobs[axis].set(dx, dy)
    },
    restore() { Object.assign(s, start) },
    labels: () => Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, v.label()])),
    label: () => axis ? knobs[axis].label() : Object.values(knobs).map(k => k.label()).join(' · '),
  }
}
// The sample beside the arrows: the brush itself, at its new settings (up to 36 px wide), with the
// wobble a hand would leave at that Smoothing.
function brushSample(knob) {
  if (knob.eraser) return null
  try {
    const ps = { ...state.presets[knob.name] }, j = (1 - (ps.smoothing ?? 50) / 100) * 5, pts = []
    for (let i = 0; i <= 40; i++) pts.push({ x: 12 + i * 3.15, y: 28 + Math.sin(i / 6.5) * 11 + (Math.sin(i * 2.7) * 0.6 + Math.sin(i * 7.3) * 0.4) * j, pressure: 0.35 + 0.5 * Math.sin(i / 40 * Math.PI), altitude: Math.PI / 2, azimuth: null })
    if ('size' in ps) ps.size = Math.min(ps.size, 36)
    const body = buildStroke(knob.name, pts, ps, { color: state.color, isPen: false, last: true, pressureOn: true, seed: 7 })
    const item = ps.fx?.length ? fx.dress(body, { fx: fx.copyFx(ps.fx), ink: state.color, seed: 7 }) : body
    return item ? item.rasterize({ resolution: 72 * 2, insert: false }).canvas.toDataURL() : null
  } catch (_) { return null }
}

function sizeDragStart(ev) {
  const at = view.viewToProject(new paper.Point(ev.offsetX, ev.offsetY))
  if (state.tool === 'hover') tools.hover.lift()
  const knob = sizeKnob()
  Object.assign(sizeDrag, { on: true, hover: false, knob, at, from: [ev.clientX, ev.clientY], ring: null, frame: 0 })
  cursorRing.visible = cursorRing2.visible = false
  arrows.show(ev.clientX, ev.clientY, knob.labels())
  arrowsNews('2d', say)
  sizeDragShow()
}

function sizeDragShow() {
  const d = sizeDrag
  d.ring?.remove()
  const r = Math.max(ringSize() / 2, 2 / view.zoom)
  d.ring = new paper.Path.Circle({ center: d.at, radius: r, strokeColor: ACCENT, strokeWidth: 1.5, strokeScaling: false,
    fillColor: new paper.Color(0.23, 0.55, 0.96, 0.18), insert: false })
  overlay.addChild(d.ring)
  arrows.update(d.knob.labels(), d.knob.axis)
  cancelAnimationFrame(d.frame)
  d.frame = requestAnimationFrame(() => { renderOptions(); arrows.update(d.knob.labels(), d.knob.axis, brushSample(d.knob)) })   // (the sliders and the sample follow)
}

function sizeDragEnd(cancel) {
  const d = sizeDrag
  if (!d.on) return
  if (cancel) d.knob.restore()
  cancelAnimationFrame(d.frame)
  d.ring?.remove(); arrows.hide()
  d.on = false
  if (state.tool === 'hover') tools.hover.drop()
  renderOptions(); refreshRing(); saveBrushes()
  say(cancel ? 'Brush put back.' : `Brush: ${d.knob.label()}.`)
}

stage.addEventListener('contextmenu', ev => ev.preventDefault())

// ---- touch (1.0): a pencil draws; fingers navigate once a pencil has been used -------------------
// Two fingers pinch to zoom and drag to pan, and a pan or zoom never draws. A two-finger tap
// undoes, a three-finger tap redoes. With a pencil in use, one finger pans, a touch and hold picks
// a colour, and a palm resting while the pencil draws is ignored (⋯ → Fingers draw too switches it).
const touch = { pts: new Map(), pinch: null, tap: null, pan: null, hold: 0, pen: false }
const fingersNavigate = () => state.fingers === 'navigate' || (state.fingers === 'auto' && state.penSeen)
const viewPointOf = (x, y) => { const r = stage.getBoundingClientRect(); return new paper.Point(x - r.left, y - r.top) }
function cancelStroke() { if (!pointerDown) return; pointerDown = false; activeTool().cancel?.(); document.body.classList.remove('drawing') }
function touchMid() { const p = [...touch.pts.values()]; return { mid: viewPointOf((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2), dist: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) } }
function touchDown(ev) {                         // true: the touch is handled here, not by the tool
  if (ev.pointerType === 'pen') { touch.pen = true; return false }
  if (ev.pointerType !== 'touch') return false
  if (touch.pen) return true                     // a palm while the pencil draws
  touch.pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY })
  capture(ev)
  const n = touch.pts.size
  touch.tap = { count: Math.max(n, touch.tap?.count || 0), time: touch.tap?.time ?? performance.now(), moved: !!touch.tap?.moved }
  if (n >= 2) {
    cancelStroke(); clearTimeout(touch.hold); touch.pan = null
    const { mid, dist } = touchMid()
    touch.pinch = { dist, zoom: view.zoom, anchor: view.viewToProject(mid) }
    return true
  }
  if (fingersNavigate()) {
    touch.pan = { x: ev.clientX, y: ev.clientY }
    const e = toEvent(ev)
    touch.hold = setTimeout(() => { if (touch.pan && !touch.tap?.moved) { tools.eyedropper.down(e); say('Colour picked.') } }, 550)
    return true
  }
  return false
}
function touchMove(ev) {
  if (ev.pointerType !== 'touch' || !touch.pts.has(ev.pointerId)) return false
  const t = touch.pts.get(ev.pointerId)
  if (Math.hypot(ev.clientX - t.x0, ev.clientY - t.y0) > 10 && touch.tap) touch.tap.moved = true
  const dx = ev.clientX - t.x, dy = ev.clientY - t.y
  t.x = ev.clientX; t.y = ev.clientY
  if (touch.pinch && touch.pts.size >= 2) {
    const { mid, dist } = touchMid()
    view.zoom = Math.min(32, Math.max(0.05, touch.pinch.zoom * dist / (touch.pinch.dist || 1)))
    view.center = view.center.add(touch.pinch.anchor.subtract(view.viewToProject(mid)))
    refreshStatus(); return true
  }
  if (touch.pan) { view.center = view.center.subtract(new paper.Point(dx, dy).divide(view.zoom)); return true }
  return false
}
function touchUp(ev) {
  if (ev.pointerType === 'pen') { touch.pen = false; return false }
  if (ev.pointerType !== 'touch' || !touch.pts.has(ev.pointerId)) return false
  const navigating = !!(touch.pinch || touch.pan || touch.pts.size > 1)
  touch.pts.delete(ev.pointerId)
  clearTimeout(touch.hold)
  if (touch.pts.size < 2) touch.pinch = null
  if (touch.pts.size === 0) {
    touch.pan = null
    const tap = touch.tap; touch.tap = null
    if (tap && tap.count >= 2 && !tap.moved && performance.now() - tap.time < 350) { tap.count === 2 ? undo() : redo(); say(tap.count === 2 ? 'Undone.' : 'Redone.') }
  }
  return navigating
}

stage.addEventListener('pointerdown', ev => {
  if (cleansing && ev.pointerType !== 'mouse') { cancelCleanse(); return }      // (a tap stops a Cleanse)
  if (document.body.classList.contains('phone') && document.body.classList.contains('card-open')) { layout.closeCard(); ev.stopImmediatePropagation(); return }   // (a phone: a tap beside a sheet closes it, and draws nothing)
  if (touchDown(ev)) { ev.stopImmediatePropagation(); return }     // (navigating: the tools don't step back)
  if (sizeDrag.on) return
  if (sizeDragWanted(ev)) { ev.preventDefault(); capture(ev); sizeDragStart(ev); return }
  // Follow symmetry: Pick line, or Alt-click, picks the line to mirror across
  if (ev.button === 0 && state.symmetry && state.sym.mode === 'follow' && ['brush', 'hover', 'eraser', 'pen'].includes(state.tool) && (pickingLine || ev.altKey)) {
    ev.preventDefault(); pickMirrorLine(toEvent(ev).point); return
  }
  if (ev.button === 2 && ['brush', 'hover', 'eraser'].includes(state.tool) && !ft.active) {   // hold: the brush wheel
    ev.preventDefault(); capture(ev); wheelRight = true; wheel.open(ev.clientX, ev.clientY); return
  }
  if (ev.button === 1 || spacePan) {               // middle button or Space: pan
    panFrom = new paper.Point(ev.offsetX, ev.offsetY); capture(ev); return
  }
  if (ev.button !== 0) return
  capture(ev)
  pointerDown = true
  activeTool().down?.(toEvent(ev))
})

stage.addEventListener('pointermove', ev => {
  if (ev.pointerType === 'pen' && !ev.buttons && !document.body.classList.contains('hover-seen')) { document.body.classList.add('hover-seen') }   // a hovering pencil: Touchpad mode can work
  if (touchMove(ev)) return
  const e = toEvent(ev, ev.getCoalescedEvents ? ev.getCoalescedEvents() : null)
  $('cursorLabel').textContent = `X ${Math.round(e.point.x)}  Y ${Math.round(e.point.y)}`
  lastViewPoint = e.viewPoint; lastClientY = ev.clientY
  if (zoomHold && !pointerDown) return          // (zooming: see zoomHoldMove)
  // A Wacom-style pen: Alt + the side button while hovering (no touch) sizes the brush too; letting
  // go of the side button ends it.
  if (!sizeDrag.on && !pointerDown && ev.pointerType === 'pen' && sizeDragWanted(ev)) { sizeDragStart(ev); sizeDrag.hover = true; return }
  if (sizeDrag.on && sizeDrag.hover && !(ev.buttons & 2)) { sizeDragEnd(false); return }
  if (sizeDrag.on) { sizeDrag.knob.apply(ev.clientX - sizeDrag.from[0], sizeDrag.from[1] - ev.clientY); sizeDragShow(); return }
  if (panFrom) {
    view.center = view.center.subtract(e.viewPoint.subtract(panFrom).divide(view.zoom)); panFrom = e.viewPoint; return
  }
  placeRing(e.point)
  if (pointerDown) activeTool().drag?.(e)
  else activeTool().move?.(e)
})

function endPointer(ev) {
  if (touchUp(ev)) return
  if (wheelRight) { wheelRight = false; ev.type === 'pointercancel' ? wheel.close() : wheel.release(); return }
  if (sizeDrag.on) { sizeDragEnd(ev.type === 'pointercancel'); return }
  if (panFrom) { panFrom = null; return }
  if (!pointerDown) return
  pointerDown = false
  activeTool().up?.(toEvent(ev))
}
stage.addEventListener('pointerup', endPointer)
stage.addEventListener('pointercancel', endPointer)
stage.addEventListener('pointerleave', () => {
  if (sizeDrag.on && sizeDrag.hover) sizeDragEnd(false)
  cursorRing.visible = cursorRing2.visible = false
  if (state.tool === 'hover' && !pointerDown) tools.hover.leave()
})
stage.addEventListener('dblclick', () => { if (state.tool === 'pen') finishPen() })

stage.addEventListener('wheel', ev => {
  ev.preventDefault()
  if (ev.ctrlKey || ev.metaKey) {
    zoomAt(Math.exp(-ev.deltaY * 0.01), new paper.Point(ev.offsetX, ev.offsetY))
  } else {
    view.center = view.center.add(new paper.Point(ev.deltaX, ev.deltaY).divide(view.zoom))
  }
}, { passive: false })

function ringSize() {
  if (erasingNow()) return state.eraser.size
  const name = state.brush.preset
  return presetSize(name, state.presets[name])
}

function placeRing(point) {
  const show = ['brush', 'hover', 'eraser'].includes(state.tool) && !spacePan && !ft.active && !sizeDrag.on
  cursorRing.visible = cursorRing2.visible = show
  if (!show) return
  const r = Math.max(ringSize() / 2, 3 / view.zoom)
  for (const ring of [cursorRing, cursorRing2]) {
    ring.scale(r / (ring.bounds.width / 2 || 1))
    ring.position = point
  }
}

// Touchpad mode fills the ring while the ink flows.
function refreshRing() {
  cursorRing.fillColor = state.tool === 'hover' && tools.hover.inking ? new paper.Color(0.23, 0.55, 0.96, 0.35) : null
}

function refreshCursor() {
  stage.style.cursor = spacePan ? 'grab' : ft.active ? 'default' : tools[state.tool].cursor
  refreshSymGuide()
}

// ---- keyboard -------------------------------------------------------------------------
// True while a text field or menu has the keyboard (sliders and buttons don't).
const typing = () => {
  const el = document.activeElement
  if (!el) return false
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  return el.tagName === 'INPUT' && /^(text|search|number|)$/.test(el.getAttribute('type') || '')
}

document.addEventListener('keydown', ev => {
  const mod = ev.metaKey || ev.ctrlKey
  const key = ev.key.toLowerCase()
  if (typing()) { if (ev.key === 'Escape') document.activeElement.blur(); return }
  if (mod && ev.altKey && ev.code === 'Digit3') { ev.preventDefault(); set3D(!is3d); return }
  if (mod && key === 'e' && !ev.altKey && !ev.shiftKey) { ev.preventDefault(); cleanse(); return }
  if (ev.key === 'Escape' && cancelCleanse()) { ev.preventDefault(); return }
  if (wheel.isOpen && ev.key === 'Escape') { ev.preventDefault(); wheel.close(); return }
  if (!is3d && key === 'q' && !mod && !ev.altKey) {
    ev.preventDefault()
    if (!ev.repeat && !wheel.isOpen) { wheelKey = { time: performance.now(), ...lastClient }; wheel.open(lastClient.x, lastClient.y) }
    return
  }
  if (copy3dKey(ev)) return
  if (key === 'c' && ev.shiftKey && !mod && !ev.altKey) { ev.preventDefault(); cleanse(); return }     // Shift+C: Cleanse, as Ctrl/Cmd+E
  const lh = !mod && !sizeDrag.on && !dial && extend.keys.actionFor(ev)
  if (lh && leftHandKey(lh)) { ev.preventDefault(); return }
  if (dial && ev.key === 'Escape') { ev.preventDefault(); dialEnd(true); return }
  if (is3d) {
    if (mod && key === 'c') { ev.preventDefault(); if (ev.shiftKey) copySvg(); else { studio.copySelection(); openCopy3d() } return }
    studio.keydown(ev)
    return
  }

  if (sizeDrag.on) { ev.preventDefault(); if (ev.key === 'Escape') sizeDragEnd(true); return }
  if (turn.active && turn.keydown(ev)) return
  if (key === 't' && ev.shiftKey && !mod && !ev.altKey) { ev.preventDefault(); if (ft.active) ftCommit(); turn.start(); return }   // The Turn
  if (key === ' ' && !spacePan) { spacePan = true; refreshCursor(); ev.preventDefault(); return }
  // Free Transform: T always (browser tabs keep Ctrl/Cmd+T for a new tab), Ctrl/Cmd+T where it reaches the page.
  if ((mod && key === 't') || (key === 't' && !mod && !ev.altKey && !ev.shiftKey)) { ev.preventDefault(); ft.active ? ftCommit() : ftStart(); return }
  if (ft.active && ev.key === 'Enter') { ev.preventDefault(); ftCommit(); return }
  if (ft.active && ev.key === 'Escape') { ev.preventDefault(); ftCancel(); return }
  if (mod && key === 'z') { ev.preventDefault(); if (ft.active) ftCancel(); ev.shiftKey ? redo() : undo(); return }
  if (mod && key === 'y') { ev.preventDefault(); redo(); return }
  if (mod && (key === '=' || key === '+')) { ev.preventDefault(); zoomAt(1.25); return }
  if (mod && key === '-') { ev.preventDefault(); zoomAt(0.8); return }
  if (mod && key === '0') { ev.preventDefault(); fitView(); return }
  if (mod && key === '1') { ev.preventDefault(); actualSize(); return }
  if (mod && key === 'c') { ev.preventDefault(); ev.shiftKey ? copySvg() : copyPng(); return }
  if (mod && key === 'b' && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); toggleTouchpad(); return }
  if (mod && key === 'a' && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); selectAll(); return }
  if (mod) return

  if (state.tool === 'hover' && key === 'd') {      // Touchpad mode: hold D to lift the pen
    ev.preventDefault()
    if (!ev.repeat) tools.hover.lift()
    return
  }
  if (state.tool === 'hover' && (ev.key === 'Enter' || ev.key === 'Escape')) {     // Touchpad mode: freeze, resume
    ev.preventDefault()
    if (ev.key === 'Enter' && !ev.repeat) tools.hover.toggle(); else tools.hover.freeze()
    return
  }
  if (state.tool === 'hover' && (key === 'e' || key === 'b' || key === 'n') && !ev.shiftKey && !ev.altKey) {
    if (key === 'n') { toggleTouchpad(); return }
    tools.hover.split(); state.touchpad.erase = key === 'e'; renderOptions(); refreshRing(); saveBrushes()
    say(state.touchpad.erase ? 'Touchpad mode: erasing. B to draw.' : 'Touchpad mode: drawing. E to erase.')
    return
  }
  if (ev.key === 'Enter' || ev.key === 'Escape') {
    if (state.tool === 'pen') finishPen()
    else { clearSelection(); refresh() }
    return
  }
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); removePicked(); return }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
  if (arrows[key]) {
    const [dx, dy] = arrows[key], step = ev.shiftKey ? 10 : 1
    if (tools.move.nudge(dx * step, dy * step)) ev.preventDefault()
    return
  }
  if ((key === '[' || key === ']' || key === '{' || key === '}') && ev.shiftKey) { fxAmount(key === ']' || key === '}' ? 1 : -1); return }
  if (key === '[' || key === ']') { resize(key === ']' ? 1 : -1); renderOptions(); return }
  // X: in the Scope tool it clears the scope; elsewhere it swaps black and white, as in Adobe apps.
  // Shift+X clears the scope from any tool.
  if (key === 'x' && (ev.shiftKey || state.tool === 'scope')) {
    if (doc.scope) { clearScope(); renderOptions() } else say('No scope to clear.')
    return
  }
  if (key === 'x') { setColor(state.color.toLowerCase() === '#ffffff' ? '#000000' : '#ffffff'); return }
  if (key === 'z' && !ev.shiftKey && !ev.altKey) {     // hold Z: zoom by moving; tap: the Zoom tool
    ev.preventDefault()
    if (!ev.repeat && !zoomHold && !pointerDown) zoomHoldStart()
    return
  }
  if (key === 'd') { setColor('#000000'); return }
  const tool = TOOL_LIST.find(t => t.key === key)
  if (tool) setTool(tool.id)
})

document.addEventListener('keyup', ev => {
  if (ev.key === 'Alt' && sizeDrag.on && sizeDrag.hover) sizeDragEnd(false)     // (a hovering pen's size drag ends with Alt)
  if (ev.key.toLowerCase() === 'q' && wheelKey) {
    const k = wheelKey; wheelKey = null
    if (wheel.isOpen && !wheel.isSticky) {
      const tap = performance.now() - k.time < 250 && Math.hypot(lastClient.x - k.x, lastClient.y - k.y) < 5
      if (tap) wheel.stay(); else wheel.release()
    }
    return
  }
  if (is3d) { studio.keyup(ev); return }
  if (ev.key === ' ') { spacePan = false; panFrom = null; refreshCursor() }
  if (ev.key.toLowerCase() === 'd' && state.tool === 'hover') tools.hover.drop()
  if (ev.key.toLowerCase() === 'z') zoomHoldEnd()
})

// ---- left-hand keys (1.1.11, extend.js): 1/2 size, 3/4 Smoothing, 5 Pressure, Shift+1…0 opacity,
// Alt+1 Symmetry on or off, Alt+2 the next symmetry mode; in 3D the studio decides (Draw, Sculpt,
// Relief, a selected piece's mirror). Holding a key repeats it. The readout shows the value.
// Returns false for a key that does nothing here, so it goes on to its usual job (if any).
const SYM_MODES = [['centre', 'Centre line'], ['follow', 'Follow'], ['around', 'Around'], ['angled', 'Angled']]
function leftHandKey({ action, value }) {
  if (is3d) {
    const out = studio.adjust(action, value)
    if (out === false) return false
    if (out) extend.readout(out)
    return true
  }
  if (action === 'draw-kind') return false
  if (action.startsWith('sym-')) {
    if (!['brush', 'hover', 'eraser', 'pen', 'direct'].includes(state.tool)) { extend.readout('Symmetry is for the Brush, Eraser, Pen and Direct Selection'); return true }
    const S = state.sym
    if (action === 'sym-x') { state.symmetry = !state.symmetry; pickingLine = false }
    else if (action === 'sym-y') {
      const i = SYM_MODES.findIndex(([m]) => m === S.mode)
      if (state.symmetry) S.mode = SYM_MODES[(i + 1) % SYM_MODES.length][0]
      state.symmetry = true
      pickingLine = S.mode === 'follow' && !findByUid(S.line)
      if (pickingLine) say('Follow: click the line to mirror across. Alt-click switches it later.')
    } else { extend.readout('Alt+3 is 3D\'s Z symmetry'); return true }
    saveBrushes(); refreshSymGuide(); refreshCursor(); renderOptions()
    extend.readout(state.symmetry ? `Symmetry: ${SYM_MODES.find(([m]) => m === S.mode)[1]}` : 'Symmetry off')
    return true
  }
  const erasing = erasingNow()
  if (state.tool === 'bucket' && action === 'opacity') {          // (number keys set the fill's opacity, as in Photoshop)
    state.bucket.opacity = value; saveBrushes(); renderOptions(); extend.readout(`Opacity ${value} %`); return true
  }
  if (!['brush', 'hover', 'eraser'].includes(state.tool)) { extend.readout('1–5 and Shift+1…0 are for the Brush and Eraser'); return true }
  const ps = erasing ? state.eraser : state.presets[state.brush.preset], base = erasing ? 'eraser' : baseOf(state.brush.preset)
  let text
  if (action === 'size-down' || action === 'size-up') {
    resize(action === 'size-up' ? 1 : -1)
    text = base === 'fineliner' ? `Nib ${ps.nib} mm` : base === 'stitch' ? `Weight ${ps.weight} px` : `${erasing ? 'Eraser' : 'Size'} ${ps.size} px`
  } else if (action === 'smooth-down' || action === 'smooth-up') {
    if (!('smoothing' in ps)) { extend.readout(erasing ? 'The eraser has no Smoothing' : 'This brush has no Smoothing'); return true }
    ps.smoothing = clamp(ps.smoothing + (action === 'smooth-up' ? 5 : -5), 0, 100)
    text = `Smoothing ${ps.smoothing} %`
  } else if (action === 'pressure') {
    const pr = erasing ? state.eraser : state.tool === 'hover' ? state.touchpad : state.brush
    pr.pressure = !pr.pressure
    text = `Pressure ${pr.pressure ? 'on' : 'off'}`
  } else if (action === 'opacity') {
    if (erasing || !('opacity' in ps)) { extend.readout(erasing ? 'The eraser has no opacity' : 'This brush has no opacity'); return true }
    ps.opacity = clamp(value, base === 'marker' ? 10 : 5, 100)
    text = `Opacity ${ps.opacity} %`
  } else return false
  saveBrushes(); renderOptions(); refreshRing()
  extend.readout(text)
  return true
}

// [ and ]: the current tool's size, or the fineliner's next nib.
function resize(dir) {
  if (erasingNow()) {
    const e = state.eraser, step = e.size < 10 ? 1 : e.size < 50 ? 5 : 10
    e.size = Math.max(1, Math.min(300, e.size + dir * step)); return
  }
  const name = state.brush.preset
  const s = state.presets[name], base = baseOf(name)
  if (base === 'fineliner') {
    const i = NIBS.findIndex(([n]) => n === s.nib)
    s.nib = NIBS[Math.max(0, Math.min(NIBS.length - 1, i + dir))][0]
  } else if (base === 'stitch') {
    s.weight = Math.max(0.5, Math.min(4, Math.round((s.weight + dir * 0.2) * 10) / 10))
  } else {
    const step = s.size < 10 ? 1 : s.size < 50 ? 5 : 10
    s.size = Math.max(1, Math.min(300, s.size + dir * step))
  }
}

// Shift+[ and Shift+]: the brush's first effect's main amount (glow size, shadow distance, echoes…).
function fxAmount(dir) {
  const ps = state.presets[state.brush.preset]
  const e = fx.activeFx(ps.fx)[0]
  const main = e && fx.EFFECTS[e.type].main
  if (!main) { say('This brush has no effects. Add some in the Effects panel (fx).'); return }
  const [, label, lo, hi, unit, step = 1] = fx.EFFECTS[e.type].controls.find(c => c[0] === main)
  const by = Math.max(step, Math.round((hi - lo) / 40 / step) * step)
  e[main] = clamp(Math.round((e[main] + dir * by) / step) * step, lo, hi)
  fxPanel?.render()
  say(`${fx.EFFECTS[e.type].label}: ${label} ${e[main]}${unit}`)
}

// ---- the History dial: hold Ctrl/Cmd and right-drag in a circle round where you pressed.
// Anticlockwise winds back (undo), clockwise forward (redo), a step for each eighth of a turn,
// like turning a clock's hands. A ring shows the steps; the drawing changes as you wind. Let go
// to keep it; Esc goes back to where you started. Both studios (3D's right-drag orbits; with
// Ctrl/Cmd held it winds history instead).
const DIAL_STEP = Math.PI / 4, DIAL_DEAD = 18
let dial = null
const history = () => is3d ? studio.history() : { undo: undoStack.length, redo: redoStack.length }
const stepBack = () => { if (is3d) studio.undo(); else undo() }
const stepOn = () => { if (is3d) studio.redo(); else redo() }
function dialStart(ev) {
  const el = document.createElement('div'); el.id = 'historyDial'
  el.innerHTML = `<svg viewBox="-70 -70 140 140" aria-hidden="true"><circle r="56" class="track"/>${Array.from({ length: 8 }, (_, i) => {
    const a = i * DIAL_STEP - Math.PI / 2; return `<line x1="${Math.cos(a) * 50}" y1="${Math.sin(a) * 50}" x2="${Math.cos(a) * 62}" y2="${Math.sin(a) * 62}"/>` }).join('')}<path class="arc"/><circle r="5" class="hand"/></svg><b>0</b><span>Circle anticlockwise to undo, clockwise to redo</span>`
  el.style.left = `${ev.clientX}px`; el.style.top = `${ev.clientY}px`
  document.body.appendChild(el)
  dial = { id: ev.pointerId, cx: ev.clientX, cy: ev.clientY, a: null, turned: 0, at: 0, el, start: history() }
}
function dialMove(ev) {
  const dx = ev.clientX - dial.cx, dy = ev.clientY - dial.cy
  if (Math.hypot(dx, dy) < DIAL_DEAD) return
  const a = Math.atan2(dy, dx)
  if (dial.a !== null) { let d = a - dial.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; dial.turned += d }
  dial.a = a
  // clockwise on screen is a growing angle (y points down): redo; anticlockwise: undo
  let want = Math.trunc(dial.turned / DIAL_STEP)
  want = Math.max(-dial.start.undo, Math.min(dial.start.redo, want))
  while (dial.at > want) { stepBack(); dial.at-- }
  while (dial.at < want) { stepOn(); dial.at++ }
  dialDraw(want !== Math.trunc(dial.turned / DIAL_STEP))
}
function dialDraw(atEnd) {
  const t = Math.max(-2 * Math.PI + 0.01, Math.min(2 * Math.PI - 0.01, dial.turned)), r = 56, a0 = -Math.PI / 2, a1 = a0 + t
  const big = Math.abs(t) > Math.PI ? 1 : 0, sweep = t > 0 ? 1 : 0
  dial.el.querySelector('.arc').setAttribute('d', Math.abs(t) < 0.02 ? '' : `M ${r * Math.cos(a0)} ${r * Math.sin(a0)} A ${r} ${r} 0 ${big} ${sweep} ${r * Math.cos(a1)} ${r * Math.sin(a1)}`)
  dial.el.classList.toggle('back', dial.turned < 0)
  const h = dial.el.querySelector('.hand'); h.setAttribute('cx', r * Math.cos(a1)); h.setAttribute('cy', r * Math.sin(a1))
  dial.el.querySelector('b').textContent = dial.at > 0 ? `+${dial.at}` : dial.at < 0 ? `\u2212${-dial.at}` : '0'
  dial.el.querySelector('span').textContent = atEnd ? (dial.at < 0 ? 'The start of the history' : 'Nothing more to redo')
    : dial.at < 0 ? `Undo ${-dial.at}` : dial.at > 0 ? `Redo ${dial.at}` : 'Circle anticlockwise to undo, clockwise to redo'
}
function dialEnd(cancel = false) {
  const d = dial; if (!d) return
  dial = null; d.el.remove(); dialJustEnded = performance.now()
  if (cancel) { while (d.at < 0) { stepOn(); d.at++ } while (d.at > 0) { stepBack(); d.at-- } say('History dial: back where you started.'); return }
  if (d.at) say(d.at < 0 ? `Undid ${-d.at} step${d.at === -1 ? '' : 's'}. Circle clockwise (or Ctrl/Cmd+Shift+Z) to redo.` : `Redid ${d.at} step${d.at === 1 ? '' : 's'}.`)
}
let dialJustEnded = 0
const dialWanted = ev => ev.button === 2 && (ev.ctrlKey || ev.metaKey) && !typing() && !!ev.target.closest?.('#stage, #stage3d, #stageWrap')
document.addEventListener('pointerdown', ev => {
  if (!dialWanted(ev) || dial) return
  ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation()
  try { ev.target.setPointerCapture(ev.pointerId) } catch (_) { /* synthetic */ }
  dialStart(ev)
}, { capture: true })
addEventListener('pointermove', ev => { if (dial && ev.pointerId === dial.id) { ev.stopPropagation(); dialMove(ev) } }, { capture: true })
addEventListener('pointerup', ev => { if (dial && ev.pointerId === dial.id) { ev.stopPropagation(); dialEnd() } }, { capture: true })
addEventListener('pointercancel', ev => { if (dial && ev.pointerId === dial.id) dialEnd(true) }, { capture: true })
document.addEventListener('contextmenu', ev => { if (dial || performance.now() - dialJustEnded < 400) ev.preventDefault() }, { capture: true })

// ---- paste and drop -------------------------------------------------------------------
const SVG_TEXT = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i

// Pasted work goes into the scope, else the sheet, else (Infinite) the middle of the view.
// `exact`: fill the area edge to edge (a 3D render framed to the scope's shape).
function fitIntoSheet(item, exact = false) {
  const area = doc.scope ? scopeRect()
    : doc.mode === 'sheet' ? new paper.Rectangle(0, 0, SHEET.w, SHEET.h) : view.bounds
  const margin = exact ? 0 : Math.min(40, area.width / 10)
  const fit = Math.min((area.width - margin * 2) / item.bounds.width, (area.height - margin * 2) / item.bounds.height)
  const scale = exact ? fit : Math.min(1, fit)
  if (scale !== 1) item.scale(scale)
  item.position = area.center
}

function placeSvg(text) {
  const item = project.importSVG(text, { insert: false, expandShapes: true })
  if (!item) throw new Error('unreadable SVG')
  addLayer(layerNameSuggestion('SVG'))
  activeLayer.addChild(item)
  // An imported SVG often starts with an invisible clip/background rect; keep it as is.
  fitIntoSheet(item)
  item.data = { kind: 'svg', uid: nextUid() }
  commit()
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('unreadable image'))
    img.src = src
  })
}

async function placeRaster(file, exact = false) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    const src = c.toDataURL('image/png')
    await loadImage(src)
    const raster = new paper.Raster({ source: src, insert: false })
    await new Promise(r => { if (raster.loaded) r(); else raster.onLoad = r })
    addLayer(layerNameSuggestion('Image'))
    activeLayer.addChild(raster)
    raster.data = { kind: 'image', uid: nextUid() }
    // Show the picture at sheet scale: a 2400 px render fills the sheet, not 2× it.
    fitIntoSheet(raster, exact)
    commit()
  } finally {
    URL.revokeObjectURL(url)
  }
}

function place(task) {
  say('Placing…')
  Promise.resolve().then(task)
    .then(() => say('Placed on a new layer: draw over it, or move it with V.'))
    .catch(() => say('That file could not be read as an image or SVG.'))
}

function placeFile(file) {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return file.text().then(placeSvg)
  return placeRaster(file)
}

document.addEventListener('paste', ev => {
  const data = ev.clipboardData; if (!data) return
  const item = [...data.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))
  const text = data.getData('text/plain')
  if (is3d) {      // a picture becomes fabric on the selected piece; otherwise the pieces copied or cut
    if (typing()) return
    ev.preventDefault()
    if (item) { studio.pasteCancel(); studio.pasteImage(item.getAsFile()) } else studio.paste()
    return
  }
  if (item) { ev.preventDefault(); place(() => placeFile(item.getAsFile())); return }
  if (typing()) return
  if (SVG_TEXT.test(text)) { ev.preventDefault(); place(() => placeSvg(text)) }
})

// Import an image, or take a photo (phones: the ⋯ menu, where there is no paste or drop).
function pickImage(camera) {
  const input = document.createElement('input')
  input.type = 'file'; input.accept = 'image/*,.svg'
  if (camera) input.setAttribute('capture', 'environment')
  input.addEventListener('change', () => { const file = input.files?.[0]; if (file) place(() => placeFile(file)) })
  input.click()
}

const wrap = $('stageWrap')
wrap.addEventListener('dragover', ev => { ev.preventDefault(); wrap.classList.add('dropping') })
wrap.addEventListener('dragleave', () => wrap.classList.remove('dropping'))
wrap.addEventListener('drop', ev => {
  ev.preventDefault(); wrap.classList.remove('dropping')
  const file = [...ev.dataTransfer.files].find(f => f.type.startsWith('image/') || /\.svg$/i.test(f.name))
  if (file) place(() => placeFile(file)); else say('Drop an image or an SVG file.')
})

// ---- export: SVG and PNG ----------------------------------------------------------------
// `pick(item)`: what to draw for an item (a clone, a part-drawn stroke, or null): the timelapse uses it.
function toSvg({ transparent = false, pick = item => item.clone({ insert: false }) } = {}) {
  const area = exportArea(), box = new paper.Rectangle(area.x, area.y, area.w, area.h)
  // Only what reaches into the area travels; the viewBox crops the rest. Groups become nested <g>.
  const exportLayer = layer => {
    const copy = layer.clone({ insert: false, deep: false })
    for (const item of layer.children) {
      if (item.data?.content) { if (item.visible) { const sub = exportLayer(item); if (sub) copy.addChild(sub) } }
      else if (item.bounds.intersects(box)) { const it = pick(item); if (it) copy.addChild(it) }
    }
    return copy.children.length ? copy : null
  }
  const copies = contentLayers().filter(l => l.visible).map(exportLayer).filter(Boolean)
  let body = '', defs = ''
  if (copies.length) {
    // One export for the whole sheet (gradients get one set of ids); then the effects: blur
    // filters, grain dots as paths, layer shadows and glows (fx.js).
    const root = new paper.Layer({ children: copies.map(c => fx.forExport(c)), insert: false })
    const node = root.exportSVG({ asString: false, precision: 2 })
    defs = fx.svgEffects(node, area)
    const ser = new XMLSerializer()
    body = (node.nodeName.toLowerCase() === 'svg' ? [...node.childNodes] : [node]).map(n => ser.serializeToString(n)).join('')
  }
  // Drop Paper.js bookkeeping so the file opens cleanly in Illustrator and Figma.
  body = (defs ? `<defs>${defs}</defs>` : '') + body
    .replace(/ data-paper-data="[^"]*"/g, '')
    .replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')
    .replace(/ stroke-width="none"/g, '')
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${area.w}" height="${area.h}" viewBox="${area.x} ${area.y} ${area.w} ${area.h}">` +
    `${transparent ? '' : `<rect x="${area.x}" y="${area.y}" width="${area.w}" height="${area.h}" fill="#ffffff"/>`}${body}</svg>`
}

async function toPngCanvas({ transparent = false } = {}) {
  const area = exportArea()
  const scale = Math.min(2, 8000 / Math.max(area.w, area.h))   // 2×, capped at 8000 px a side
  const svg = toSvg({ transparent })
  const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
  const c = document.createElement('canvas')
  c.width = Math.round(area.w * scale); c.height = Math.round(area.h * scale)
  const g = c.getContext('2d')
  if (!transparent) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
  g.drawImage(img, 0, 0, c.width, c.height)
  return c
}
const toPngBlob = () => toPngCanvas().then(c => new Promise(r => c.toBlob(r, 'image/png')))

// Copy and Send take the 2D sheet, or the 3D view while 3D is on.
const exportSource = () => is3d
  ? { has: studio.hasContent, png: studio.toPngBlob, svg: studio.toSvg, name: 'the 3D view' }
  : { has: hasContent, png: toPngBlob, svg: async () => toSvg(), name: areaName() }

const toBase64 = async blob => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

async function copyPng() {
  const src = exportSource()
  if (!src.has()) { say('Nothing to copy yet.'); return }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': src.png() })])
    say(`Copied ${src.name} as a PNG.`)
  } catch (_) { say('This browser blocked copying the image. Use Copy SVG or Send.') }
}

async function copySvg() {
  const src = exportSource()
  if (!src.has()) { say('Nothing to copy yet.'); return }
  try { await navigator.clipboard.writeText(await src.svg()); say(`Copied ${src.name} as SVG.`) }
  catch (_) { say('This browser blocked copying. Use Send.') }
}

// ---- Copy in 3D (Ctrl/Cmd+C, or Copy ▾): a numbered list at the top right; press its number.
// PNG and SVG go on the clipboard as they are. A browser page can't put a model file on the
// clipboard, so a 3D file is saved into the project's drampt-sketches folder (by the drampt
// server) and its full path is copied: paste it into Blender's File › Import path bar, into
// CLO3D's or Marvelous Designer's open box, or into the chat for Claude.
const COPY3D = [
  ['png', 'PNG', 'image of this view: pastes anywhere'],
  ['svg', 'SVG', 'this view, for Illustrator and Figma'],
  ['glb', 'GLB', 'Blender, web, AR (metres)'],
  ['obj', 'OBJ', 'CLO3D, Marvelous, ZBrush (mm)'],
  ['stl', 'STL', '3D printing (mm)'],
  ['usdz', 'USDZ', 'Apple AR, iPhone and iPad (metres)'],
]
function closeCopy3d() { $('copy3dMenu')?.remove() }
function openCopy3d() {
  if ($('copy3dMenu')) { closeCopy3d(); return }
  const m = document.createElement('div')
  m.id = 'copy3dMenu'; m.className = 'menu'; m.setAttribute('role', 'menu')
  m.insertAdjacentHTML('beforeend', '<span class="menuhead">Copy as… press a number</span>')
  COPY3D.forEach(([fmt, name, what], i) => {
    const b = document.createElement('button'); b.id = `copy3d-${fmt}`; b.setAttribute('role', 'menuitem')
    b.innerHTML = `<span class="num">${i + 1}</span><b>${name}</b> <span class="what">${what}</span>`
    b.addEventListener('click', () => copy3dAs(fmt))
    m.appendChild(b)
  })
  m.insertAdjacentHTML('beforeend', '<span class="menunote">3D files are saved in drampt-sketches and their path is copied: paste it into File › Import in Blender, or into the chat. Ctrl/Cmd+V here pastes a copy of the selected pieces.</span>')
  document.body.appendChild(m)
  placeMenu(m, document.body.classList.contains('lite') && $('copyMenuBtn') ? $('copyMenuBtn') : $('send'))
}
function copy3dKey(ev) {
  if (!$('copy3dMenu')) return false
  if (ev.key === 'Escape') { ev.preventDefault(); closeCopy3d(); return true }
  const n = Number(ev.key)
  if (Number.isInteger(n) && n >= 1 && n <= COPY3D.length && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); copy3dAs(COPY3D[n - 1][0]); return true }
  return false
}
document.addEventListener('pointerdown', ev => { if ($('copy3dMenu') && !ev.target.closest('#copy3dMenu, #copyMenuBtn')) closeCopy3d() })
document.addEventListener('click', ev => {     // in 3D, Lite's Copy ▾ opens the numbered list
  if (is3d && ev.target.closest?.('#copyMenuBtn')) { ev.stopPropagation(); ev.preventDefault(); studio.copySelection(); openCopy3d() }
}, { capture: true })

async function copy3dAs(fmt) {
  closeCopy3d()
  if (fmt === 'png') return copyPng()
  if (fmt === 'svg') return copySvg()
  const name = COPY3D.find(c => c[0] === fmt)[1]
  if (!studio?.hasContent()) { say('Add something in 3D first.'); return }
  say(`Copying as ${name}…`)
  // The clipboard write starts now, while the key press still counts, and fills in when the file is saved.
  let saved
  const path = (async () => {
    const out = await studio.exportFile(fmt)
    if (!out) throw new Error('empty')
    if (window.dramptSave) { saved = `drampt-3d-${stampNow()}.${out.ext}`; await saveFile(saved, out.blob); throw Object.assign(new Error('page'), { code: 'page' }) }
    const res = await fetch('/model', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ext: out.ext, data: await toBase64(out.blob) }) })
    if (!res.ok) throw new Error(String(res.status))
    return (await res.json()).path
  })()
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': path.then(p => new Blob([p], { type: 'text/plain' })) })])
    say(`Copied as ${name}: the file is saved in drampt-sketches and its path is on the clipboard (${(await path).split(/[\\/]/).pop()}). Paste it into File › Import in Blender, or into the chat.`)
  } catch (err) {
    const p = await path.catch(e => e)
    if (p?.code === 'page') say(`Saved as ${saved}: this test page can't put a 3D file on the clipboard (in Claude Code its path is copied).`)
    else if (typeof p === 'string') say(`Saved ${p}, but the browser blocked the clipboard: copy the path from here.`)
    else say(`Couldn't copy as ${name}: is Claude Code still open?`)
  }
}

// Send: to the project through the drampt server, or (test page) to whatever
// `window.dramptSend` does.
async function send() {
  finishPen()
  const src = exportSource()
  if (!src.has()) { say(is3d ? 'Add something in 3D first.' : 'Draw or paste something first.'); return }
  const button = $('send')
  button.disabled = true
  say('Sending…')
  try {
    if (window.dramptSend) { await window.dramptSend({ toSvg: src.svg, toPngBlob: src.png, note: $('note').value.trim(), say }); return }
    const body = { png: await toBase64(await src.png()), svg: await src.svg(), note: $('note').value }
    if (is3d) {
      const glb = await studio.toGlb()
      if (glb) body.glb = await toBase64(new Blob([glb]))
    }
    const res = await fetch('/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) throw new Error(String(res.status))
    const saved = await res.json()
    say(`Sent. Saved ${saved.png}, .svg${saved.glb ? ' and .glb' : ''} in your project.`)
    $('note').value = ''
  } catch (_) {
    say('Not sent: is Claude Code still open? Your sheet is still here.')
  } finally {
    button.disabled = false
  }
}

// ---- Free Transform (Ctrl/Cmd+T) -----------------------------------------------------------
// The items are redrawn from untouched copies on every change, so nothing drifts.
// The transform is a centre (cx, cy), a scale (sx, sy) and an angle around the
// original box's centre: matrix = translate(c) · rotate · scale · translate(−c0).
const ft = { active: false, items: [], originals: [], box: null, p: null, marks: null, fromSelection: false, link: true }
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]

function ftMatrix(p = ft.p) {
  const c0 = ft.box.center
  return new paper.Matrix().translate(p.cx, p.cy).rotate(p.deg).scale(p.sx, p.sy).translate(-c0.x, -c0.y)
}

function ftParams(m) {
  const det = m.a * m.d - m.b * m.c
  const deg = Math.atan2(m.b, m.a) * 180 / Math.PI
  const sx = Math.hypot(m.a, m.b), sy = Math.hypot(m.c, m.d) * (det < 0 ? -1 : 1)
  const c = m.transform(ft.box.center)
  return { cx: c.x, cy: c.y, sx, sy, deg }
}

function ftStart() {
  if (ft.active) return
  finishPen()
  if (state.tool === 'hover') tools.hover.stop()
  endSpineEdit()
  let items = selection.slice(), fromSelection = items.length > 0
  if (!items.length && directPath) items = [topItem(directPath)]
  if (!items.length) {
    const layer = editableLayer(); if (!layer) return
    items = layer.children.slice()
  }
  if (!items.length) { say('Nothing to transform on this layer.'); return }
  for (const it of selection) it.bounds.selected = false
  if (directPath) directPath.selected = false
  let box = null
  for (const it of items) box = box ? box.unite(it.bounds) : it.bounds.clone()
  Object.assign(ft, { active: true, items, fromSelection, box,
    originals: items.map(it => it.clone({ insert: false })),
    p: { cx: box.center.x, cy: box.center.y, sx: 1, sy: 1, deg: 0 } })
  ftDraw(); renderOptions(); refreshCursor()
  say(layout?.touch ? 'Free Transform: drag inside to move, a handle to scale (Free proportions and From centre are in the bar), outside to rotate. ✓ Apply or ✕ Cancel.'
    : 'Free Transform: drag inside to move, a handle to scale (Shift: free, Alt: from centre), outside to rotate (Shift: 15°). Enter applies, Esc cancels.')
}

function ftApply() {
  const m = ftMatrix(), inSet = new Set(ft.items.map(it => it.data?.uid))
  ft.items = ft.items.map((it, i) => {
    const fresh = ft.originals[i].clone({ insert: false })
    fresh.transform(m)
    it.replaceWith(fresh)
    if (fx.isFx(fresh)) fx.refresh(fresh, { draft: true })
    return fresh
  })
  for (const it of ft.items) if (it.data?.twin && !inSet.has(it.data.twin)) syncTwin(it)
  ftDraw()
}

function ftDraw() {
  ft.marks?.remove(); ft.marks = null
  if (!ft.active) return
  const m = ftMatrix(), b = ft.box
  const at = ([u, v]) => m.transform(new paper.Point(b.x + u * b.width, b.y + v * b.height))
  const frame = new paper.Path({ segments: [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), closed: true,
    strokeColor: ACCENT, strokeWidth: 1, strokeScaling: false, insert: false })
  const size = 8 / view.zoom
  const handles = HANDLES.map(h => new paper.Path.Rectangle({ center: at(h), size: [size, size],
    fillColor: 'white', strokeColor: ACCENT, strokeWidth: 1, strokeScaling: false, insert: false }))
  const c = at([0.5, 0.5])
  const centre = new paper.Path.Circle({ center: c, radius: 3 / view.zoom, strokeColor: ACCENT,
    strokeWidth: 1, strokeScaling: false, insert: false })
  ft.marks = new paper.Group({ children: [frame, ...handles, centre], insert: false })
  overlay.addChild(ft.marks)
}

// What the pointer is over: a handle (index), inside the box, or outside it (rotate).
function ftHit(point) {
  const m = ftMatrix(), b = ft.box
  const at = ([u, v]) => m.transform(new paper.Point(b.x + u * b.width, b.y + v * b.height))
  const i = HANDLES.findIndex(h => at(h).getDistance(point) < 9 / view.zoom)
  if (i >= 0) return { kind: 'handle', index: i }
  const frame = new paper.Path({ segments: [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), closed: true, insert: false })
  return { kind: frame.contains(point) ? 'move' : 'rotate' }
}

const ftTool = (() => {
  let grab = null
  const cursors = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize']
  return {
    down(e) { grab = { ...ftHit(e.point), start: e.point, p0: { ...ft.p }, m0: ftMatrix() } },
    move(e) {
      const h = ftHit(e.point)
      stage.style.cursor = h.kind === 'handle' ? cursors[h.index] : h.kind === 'move' ? 'move' : 'alias'
    },
    drag(e) {
      if (!grab) return
      const { p0, m0, start } = grab
      if (grab.kind === 'move') {
        ft.p = { ...p0, cx: p0.cx + e.point.x - start.x, cy: p0.cy + e.point.y - start.y }
      } else if (grab.kind === 'rotate') {
        const c = new paper.Point(p0.cx, p0.cy)
        let deg = p0.deg + e.point.subtract(c).angle - start.subtract(c).angle
        if (e.shift) deg = Math.round(deg / 15) * 15
        ft.p = { ...p0, deg }
      } else {
        const b = ft.box, [u, v] = HANDLES[grab.index]
        const local = m0.inverted().transform(e.point)
        const handle = new paper.Point(b.x + u * b.width, b.y + v * b.height)
        const pivot = (e.alt || ft.centre) ? b.center : new paper.Point(b.x + (1 - u) * b.width, b.y + (1 - v) * b.height)
        let sx = u === 0.5 ? 1 : (local.x - pivot.x) / (handle.x - pivot.x || 1)
        let sy = v === 0.5 ? 1 : (local.y - pivot.y) / (handle.y - pivot.y || 1)
        if (u !== 0.5 && v !== 0.5 && !e.shift && !ft.free) {   // corners keep proportions unless Shift (or Free)
          const d = handle.subtract(pivot), t = local.subtract(pivot).dot(d) / (d.dot(d) || 1)
          sx = sy = t
        }
        ft.p = ftParams(m0.clone().scale(sx, sy, pivot))
      }
      ftApply(); renderTransformReadout()
    },
    up() { grab = null },
  }
})()

function ftFinishTwins() {
  const pureMove = Math.abs(ft.p.deg) < 1e-6 && Math.abs(ft.p.sx - 1) < 1e-6 && Math.abs(ft.p.sy - 1) < 1e-6
  const dx = ft.p.cx - ft.box.center.x
  const uids = new Set(ft.items.map(it => it.data?.uid))
  for (const it of ft.items) {
    if (!it.data?.twin || !uids.has(it.data.twin)) continue
    if (pureMove) it.data.axis = (it.data.axis ?? SHEET.w / 2) + dx
    else delete it.data.twin   // both halves turned or resized together: no longer a mirror pair
  }
}

function ftCommit() {
  if (!ft.active) return
  ftFinishTwins()
  const items = ft.items, fromSelection = ft.fromSelection
  ft.active = false; ft.marks?.remove(); ft.marks = null
  if (fromSelection) select(items)
  commit(); renderOptions(); refreshCursor()
  say('Transform applied. Ctrl/Cmd+Z undoes it.')
}

function ftCancel() {
  if (!ft.active) return
  ft.p = { cx: ft.box.center.x, cy: ft.box.center.y, sx: 1, sy: 1, deg: 0 }
  ftApply()
  const items = ft.items, fromSelection = ft.fromSelection
  ft.active = false; ft.marks?.remove(); ft.marks = null
  if (fromSelection) select(items)
  renderOptions(); refreshCursor(); refresh()
  say('Transform cancelled.')
}

function renderTransformOptions(bar) {
  const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
  add('<span class="toolname">Free Transform</span>')
  const field = (id, label, unit) => add(`<label for="${id}">${label} <input type="number" id="${id}" step="any" class="num"><span class="unit">${unit}</span></label>`)
  field('ft-x', 'X', 'px'); field('ft-y', 'Y', 'px')
  field('ft-w', 'W', '%')
  add(`<button id="ft-link" class="text" aria-pressed="${ft.link}" title="Keep width and height in proportion">🔗</button>`)
    .addEventListener('click', () => { ft.link = !ft.link; renderOptions() })
  field('ft-h', 'H', '%'); field('ft-a', 'Angle', '°')
  if (layout?.touch) {           // a touch screen has no Shift or Alt: these stand in
    add(`<button id="ft-free" class="text" aria-pressed="${!!ft.free}" title="Corners scale width and height freely (Shift)">Free proportions</button>`)
      .addEventListener('click', () => { ft.free = !ft.free; renderOptions() })
    add(`<button id="ft-centre" class="text" aria-pressed="${!!ft.centre}" title="Scale from the centre (Alt)">From centre</button>`)
      .addEventListener('click', () => { ft.centre = !ft.centre; renderOptions() })
  }
  add('<span class="sep"></span>')
  add('<button id="ft-commit" class="text" title="Apply (Enter)">✓ Apply</button>').addEventListener('click', ftCommit)
  add('<button id="ft-cancel" class="text" title="Cancel (Esc)">✕ Cancel</button>').addEventListener('click', ftCancel)
  const onChange = (id, fn) => $(id).addEventListener('change', e => { const v = Number(e.target.value); if (Number.isFinite(v)) { fn(v); ftApply() } renderTransformReadout(); e.target.blur() })
  onChange('ft-x', v => { ft.p.cx = v }); onChange('ft-y', v => { ft.p.cy = v })
  onChange('ft-w', v => { ft.p.sx = v / 100 * Math.sign(ft.p.sx || 1); if (ft.link) ft.p.sy = v / 100 * Math.sign(ft.p.sy || 1) })
  onChange('ft-h', v => { ft.p.sy = v / 100 * Math.sign(ft.p.sy || 1); if (ft.link) ft.p.sx = v / 100 * Math.sign(ft.p.sx || 1) })
  onChange('ft-a', v => { ft.p.deg = v })
  renderTransformReadout()
}

function renderTransformReadout() {
  const set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = String(Math.round(v * 10) / 10) }
  set('ft-x', ft.p.cx); set('ft-y', ft.p.cy); set('ft-w', ft.p.sx * 100); set('ft-h', ft.p.sy * 100); set('ft-a', ft.p.deg)
}

// ---- UI: tools strip ---------------------------------------------------------------------
const ICONS = {
  move: '<path d="M5 3l12 8-5.5 1.2L15 19l-2.2 1-3.4-6.6L5 17z" fill="currentColor"/>',
  direct: '<path d="M5 3l12 8-5.5 1.2L15 19l-2.2 1-3.4-6.6L5 17z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  pen: '<path d="M12 3l6 9-3 7H9l-3-7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 3v7.4M9 21h6" stroke="currentColor" stroke-width="1.6"/>',
  brush: '<path d="M20 3c-4 2-8.5 6.5-10.5 10l1.5 1.5C14.5 12.5 19 8 21 4z" fill="currentColor"/><path d="M8.5 14c-2 0-3.5 1.5-3.5 3.5 0 1.2-.6 2-2 2.5 3 1 6.5.2 7-2.5.3-1.6-.2-2.7-1.5-3.5z" fill="currentColor"/>',
  hover: '<path d="M20 3c-4 2-8.5 6.5-10.5 10l1.5 1.5C14.5 12.5 19 8 21 4z" fill="currentColor"/><path d="M3 20c2-1 3.5-1 5-2.5M3 16.5c1.4-.6 2.4-.7 3.4-1.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="2 2"/>',
  eraser: '<path d="M3 15l9-9 7 7-6 6H8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.5 10.5l7 7" stroke="currentColor" stroke-width="1.6"/><path d="M13 19h8" stroke="currentColor" stroke-width="1.6"/>',
  bucket: '<path d="M9 3l10 10-7 7a2 2 0 0 1-3 0l-6-6a2 2 0 0 1 0-3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 12h14" stroke="currentColor" stroke-width="1.6"/><path d="M20 15s2.2 2.700 2.200 4.200a2.200 2.200 0 0 1-4.400 0c0-1.500 2.200-4.200 2.200-4.200z" fill="currentColor"/>',
  eyedropper: '<path d="M14.5 5.5l4 4M16.5 3.5a2.1 2.1 0 013 3l-2 2-3-3z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/><path d="M13.5 6.5l-8 8-1 4 4-1 8-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v7c0 4-2.5 7-6.5 7S5 17.5 4 15l-1-3a1.5 1.5 0 012.6-1.4L8 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  scope: '<path d="M7 3v4H3M17 3v4h4M7 21v-4H3M17 21v-4h4" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="9" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 1.5"/>',
  zoom: '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.5 14.5L20 20M7.5 10h5M10 7.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eye: '<path d="M1.5 8S4 3 8 3s6.5 5 6.5 5S12 13 8 13 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor"/><path d="M5 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  plus: '<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  up: '<path d="M8 3l-4.5 5h3V13h3V8h3z" fill="currentColor"/>',
  duplicate: '<rect x="2.5" y="5" width="8" height="8.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 5V2.5h8v8.5H10.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  folder: '<path d="M1.5 4.5a1 1 0 011-1h3.5l1.5 1.5h6a1 1 0 011 1v6.5a1 1 0 01-1 1h-11a1 1 0 01-1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  merge: '<path d="M4 2.5v3.5l4 3 4-3V2.5M8 9v4.5M5.5 11.5L8 14l2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  down: '<path d="M8 13l-4.5-5h3V3h3v5h3z" fill="currentColor"/>',
  turn: '<path d="M12.6 5.2A5.5 5.5 0 1 0 13.5 9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M13.6 2.2l-.6 3.6-3.5-1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8.5" r="1.3" fill="currentColor"/>',
}
const icon = (name, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${ICONS[name]}</svg>`

function renderTools() {
  if (is3d) return studio.renderTools()
  const strip = $('tools')
  strip.innerHTML = ''
  TOOL_LIST.forEach((t, i) => {
    if (i === 2 || i === 7) strip.insertAdjacentHTML('beforeend', '<span class="divider"></span>')
    const b = document.createElement('button')
    b.id = `tool-${t.id}`
    b.innerHTML = icon(t.id)
    b.title = `${t.name} (${t.key.toUpperCase()})`
    b.setAttribute('aria-label', t.name)
    b.setAttribute('aria-pressed', String(state.tool === t.id))
    b.addEventListener('click', () => { if (wheelFromButton) { wheelFromButton = false; return } setTool(t.id) })
    if (t.id === 'brush') holdForWheel(b)
    strip.appendChild(b)
  })
  const chip = document.createElement('button')
  chip.className = 'chip'
  chip.title = 'Colour (D black, X black/white)'
  chip.style.background = state.color
  chip.addEventListener('click', () => touchLite() ? layout.openCard('color') : $('colorInput')?.click())   // (touch: the Colour sheet)
  strip.appendChild(chip)
}

// Touch: hold the Brush button and the wheel opens; drag toward a brush and let go to pick it.
let wheelFromButton = false
function holdForWheel(b) {
  let timer = 0
  b.dataset.ownHold = '1'            // (its long-press is the wheel, not an Alt+Q panel)
  b.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'mouse') return
    clearTimeout(timer)
    timer = setTimeout(() => { const r = b.getBoundingClientRect(); wheelFromButton = true; wheel.open(r.left + r.width / 2, r.top + r.height / 2) }, 450)
  })
  // (the tap that may follow a hold must not switch tools again)
  const end = () => { clearTimeout(timer); if (wheel.isOpen && wheelFromButton) { wheel.release(); setTimeout(() => { wheelFromButton = false }, 400) } }
  b.addEventListener('pointerup', end)
  b.addEventListener('pointercancel', () => { clearTimeout(timer); wheel.close(); wheelFromButton = false })
  b.addEventListener('contextmenu', ev => ev.preventDefault())
}

// ---- UI: options bar -----------------------------------------------------------------------
const escapeHtml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Reset the brush; ＋ Save brush keeps the current one (settings and effects) under your own name;
// Remove takes one of yours away.
let savingBrush = false
function brushButtons(add, name) {
  const def = PRESETS[name]
  add(`<button id="opt-reset" class="text" title="Put ${escapeHtml(def.name)} back to how ${def.mine ? 'you saved it' : 'it ships'}">↺ Reset</button>`)
    .addEventListener('click', () => { resetBrush(name); renderOptions(); fxPanel?.render(); say(`${def.name} reset.`) })
  if (savingBrush) {
    const box = add('<input id="opt-brush-name" maxlength="24" placeholder="Name your brush" aria-label="Name for this brush">')
    const done = ok => {
      if (!savingBrush) return
      savingBrush = false
      const label = box.value.trim()
      if (ok && label) {
        const id = `mine-${Date.now().toString(36)}`
        const { effectBrush: _e, ...settings } = deep(state.presets[name])
        PRESETS[id] = { ...settings, name: label, kind: def.kind, builder: baseOf(name), mine: true }
        state.presets[id] = deep(PRESETS[id])
        state.brush.preset = id
        saveBrushesNow()
        say(`${label} saved: it's in the Brush menu under Yours, and on the brush wheel.`)
      }
      renderOptions(); fxPanel?.render()
    }
    box.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); ev.stopPropagation() })
    box.addEventListener('blur', () => done(true))
    setTimeout(() => box.focus(), 0)
  } else {
    add('<button id="opt-save-brush" class="text" title="Keep this brush, its settings and effects, under a name of your own">＋ Save brush</button>')
      .addEventListener('click', () => { savingBrush = true; renderOptions() })
  }
  if (def.mine) {
    add(`<button id="opt-remove-brush" class="text" title="Remove ${escapeHtml(def.name)} from your brushes">Remove</button>`)
      .addEventListener('click', () => {
        delete PRESETS[name]; delete state.presets[name]
        state.brush.preset = def.builder || 'round'
        saveBrushesNow(); renderOptions(); fxPanel?.render(); say(`${def.name} removed.`)
      })
  }
}

function renderOptions() { renderOptionsBar(); extend?.refresh() }
function renderOptionsBar() {
  if (is3d) return studio.renderOptions()
  const bar = $('options')
  bar.innerHTML = ''
  if (ft.active) { renderTransformOptions(bar); return }
  if (turn.active) { turn.renderBar(bar); return }
  const t = TOOL_LIST.find(x => x.id === state.tool)
  const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
  const slider = (label, id, value, min, max, unit, onInput, step = min < 1 ? 0.5 : 1) => {
    const el = add(`<label for="${id}">${label} <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><span class="val">${value}${unit}</span></label>`)
    const input = el.querySelector('input'), val = el.querySelector('.val')
    input.addEventListener('input', () => { const v = Number(input.value); onInput(v); val.textContent = `${v}${unit}` })
  }
  const select = (label, id, value, options, onChange) => {
    const el = add(`<label for="${id}">${label} <select id="${id}">${options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`)
    const sel = el.querySelector('select'); sel.value = String(value)
    sel.addEventListener('change', () => { onChange(sel.value); sel.blur() })
  }
  const toggle = (id, label, pressed, title, onClick) => {
    add(`<button id="${id}" class="text" aria-pressed="${pressed}" title="${title}">${label}</button>`)
      .addEventListener('click', () => { onClick(); renderOptions() })
  }
  // Pressure feel (with a stylus): Soft, Normal or Firm, and the thinnest line.
  const feelControls = o => {
    if (!state.penSeen) return          // (it only matters with a stylus)
    select('Feel', 'opt-feel', o.feel || 'normal', [['soft', 'Soft'], ['normal', 'Normal'], ['firm', 'Firm']], v => { o.feel = v; saveBrushes() })
    slider('Thinnest', 'opt-thin', o.thin ?? 5, 5, 100, '%', v => { o.thin = v })
  }
  add(`<span class="toolname">${t.name}</span>`)

  const tp = state.touchpad
  if (t.id === 'hover') {
    const st = tools.hover.status, what = tp.erase ? 'erasing' : 'drawing'
    add(`<span id="opt-ink" class="pill tpchip ${st}" role="status"><b>${st === 'frozen' ? '❚❚' : '●'} Touchpad</b> · ${what}${st === 'frozen' ? ', frozen' : st === 'lifted' ? ', lifted (D)' : ''} · <kbd>Enter</kbd> ${st === 'frozen' ? 'resumes' : 'freezes'}</span>`)
    const seg = add(`<span class="seg" role="group" aria-label="Touchpad mode draws or erases"><button id="opt-tp-draw" aria-pressed="${!tp.erase}" title="Draw (B)">Draw</button><button id="opt-tp-erase" aria-pressed="${tp.erase}" title="Erase (E)">Erase</button></span>`)
    seg.querySelector('#opt-tp-draw').addEventListener('click', () => { tools.hover.split(); tp.erase = false; renderOptions(); refreshRing(); saveBrushes() })
    seg.querySelector('#opt-tp-erase').addEventListener('click', () => { tools.hover.split(); tp.erase = true; renderOptions(); refreshRing(); saveBrushes() })
    add('<button id="opt-tp-undo" class="text" title="Undo (Ctrl/Cmd+Z)">↶ Undo</button>').addEventListener('click', () => { tools.hover.split(); undo() })
    add('<button id="opt-tp-redo" class="text" title="Redo (Ctrl/Cmd+Shift+Z)">↷ Redo</button>').addEventListener('click', () => { tools.hover.split(); redo() })
    slider('Steady', 'opt-steady', tp.steady, 0, 40, 'px', v => { tp.steady = v })
    select('Ink starts', 'opt-tp-start', tp.start, [['settle', 'When the cursor settles'], ['instant', 'Instantly']], v => { tp.start = v; saveBrushes() })
    toggle('opt-tp-trim', 'Trim', tp.trim, 'Drop the fast dash at the end of a stroke that runs off the canvas', () => { tp.trim = !tp.trim })
    add('<span class="sep"></span>')
  }
  if (t.id === 'eraser' || (t.id === 'hover' && tp.erase)) {
    slider('Size', 'opt-size', state.eraser.size, 1, 300, 'px', v => { state.eraser.size = v })
    select('Mode', 'opt-mode', state.eraser.mode, [['area', 'Area'], ['path', 'Path'], ['object', 'Object']],
      v => { state.eraser.mode = v })
    toggle('opt-pressure', 'Pressure', state.eraser.pressure, 'Size follows stylus pressure (a mouse or touchpad draws at the Size)', () => { state.eraser.pressure = !state.eraser.pressure })
    if (state.eraser.pressure) feelControls(state.eraser)
  }
  if (t.id === 'brush' || (t.id === 'hover' && !tp.erase)) {
    const holder = state.brush
    // Pressure: the Brush's own, or (Touchpad mode) an even line unless you turn it on
    const pr = t.id === 'hover' ? tp : state.brush
    const pressureToggle = () => toggle('opt-pressure', 'Pressure', pr.pressure, 'Width follows stylus pressure (a mouse or touchpad draws at the Size)', () => { pr.pressure = !pr.pressure })
    const opts = f => Object.entries(PRESETS).filter(([, v]) => f(v)).map(([k, v]) => `<option value="${k}">${escapeHtml(v.name)}</option>`).join('')
    const mine = opts(v => v.mine)
    const menu = add(`<label for="opt-preset"><span class="plabel">Brush</span> <select id="opt-preset">
      ${opts(v => !v.effectBrush && !v.mine)}
      <optgroup label="Effect brushes">${opts(v => v.effectBrush)}</optgroup>
      ${mine ? `<optgroup label="Yours">${mine}</optgroup>` : ''}
      </select></label>`).querySelector('select')
    menu.value = holder.preset
    menu.addEventListener('change', () => { holder.preset = menu.value; renderOptions(); fxPanel?.render(); menu.blur() })
    const name = baseOf(holder.preset), ps = state.presets[holder.preset]
    if (fx.activeFx(ps.fx).length) {
      add(`<button id="opt-fx" class="text fxchip" title="This brush's effects: open the Effects panel">fx ${fx.activeFx(ps.fx).map(e => fx.EFFECTS[e.type].label).filter((l, i, a) => a.indexOf(l) === i).join(' · ')}</button>`)
        .addEventListener('click', () => openFx('brush'))
    }
    if (name === 'round') {
      slider('Size', 'opt-size', ps.size, 1, 300, 'px', v => { ps.size = v })
      slider('Opacity', 'opt-opacity', ps.opacity, 5, 100, '%', v => { ps.opacity = v })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
      pressureToggle(); if (pr.pressure) feelControls(ps)
    }
    if (name === 'fineliner') {
      select('Nib', 'opt-nib', ps.nib, NIBS.map(([mm]) => [mm, `${mm} mm`]), v => { ps.nib = Number(v) })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
    }
    if (name === 'pencil') {
      slider('Size', 'opt-size', ps.size, 1, 40, 'px', v => { ps.size = v })
      slider('Opacity', 'opt-opacity', ps.opacity, 5, 100, '%', v => { ps.opacity = v })
      slider('Shade', 'opt-shade', ps.shade, 0, 100, '%', v => { ps.shade = v })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
      feelControls(ps)
    }
    if (name === 'marker') {
      slider('Size', 'opt-size', ps.size, 2, 80, 'px', v => { ps.size = v })
      slider('Angle', 'opt-angle', ps.angle, 0, 180, '°', v => { ps.angle = v })
      slider('Opacity', 'opt-opacity', ps.opacity, 10, 100, '%', v => { ps.opacity = v })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
      pressureToggle(); if (pr.pressure) feelControls(ps)
    }
    if (name === 'stitch') {
      select('Type', 'opt-stitch-type', ps.type, [['single', 'Single needle'], ['double', 'Double needle'], ['zigzag', 'Zigzag']],
        v => { ps.type = v; renderOptions() })
      slider('Stitch', 'opt-stitch', ps.stitch, 2, 16, 'px', v => { ps.stitch = v })
      if (ps.type !== 'zigzag') slider('Gap', 'opt-gap', ps.gap, 1, 10, 'px', v => { ps.gap = v })
      if (ps.type !== 'single') slider(ps.type === 'zigzag' ? 'Width' : 'Needle gap', 'opt-needle', ps.needle, 2, 20, 'px', v => { ps.needle = v })
      slider('Weight', 'opt-weight', ps.weight, 0.5, 4, 'px', v => { ps.weight = v }, 0.1)
    }
    brushButtons(add, holder.preset)
  }
  if (t.id === 'pen') slider('Stroke', 'opt-stroke', state.pen.width, 0.5, 40, 'px', v => { state.pen.width = v })
  if (layout?.touch) {           // touch stand-ins for keys
    if (t.id === 'brush' || t.id === 'eraser') {
      add(`<button id="opt-straight" class="text" aria-pressed="${state.straight}" title="Straight lines: each stroke goes straight from where it starts (Shift)">⟋ Straight</button>`)
        .addEventListener('click', () => { state.straight = !state.straight; renderOptions() })
    }
    if (t.id === 'pen') {
      add('<button id="opt-pen-back" class="text" title="Take back the last point (Backspace)">↶ Point</button>').addEventListener('click', () => tools.pen.undoPoint())
      add('<button id="opt-pen-done" class="text" title="Finish the path (Enter)">✓ Done</button>').addEventListener('click', finishPen)
    }
    if (t.id === 'move' || t.id === 'direct') {
      add('<button id="opt-delete" class="text" title="Delete what is picked (Delete)">🗑 Delete</button>').addEventListener('click', removePicked)
    }
  }
  if (t.id === 'direct' && directPath) {
    const owner = topItem(directPath), spine = owner.data.spine
    if (spine && spineEdit) {
      add(`<span class="readout" id="opt-points">${spine.segs.length} core points</span>`)
      slider('Stroke width', 'opt-width', Math.round(spine.k * 100), 20, 300, '%', v => tools.direct.setWidth(v / 100, false))
      bar.querySelector('#opt-width').addEventListener('change', () => commit())
    } else {
      add(`<span class="readout" id="opt-points">${pathPoints(owner)} points</span>`)
      slider('Simplify', 'opt-simplify-amount', state.simplify, 1, 20, 'px', v => { state.simplify = v })
      add('<button id="opt-simplify" class="text" title="Fewer points, the same shape (within the amount)">Simplify</button>')
        .addEventListener('click', () => tools.direct.simplify(state.simplify))
    }
    add('<span class="sep"></span>')
    const sp = state.stitchPath
    add('<button id="opt-stitch-along" class="text" title="Add a topstitch beside this path, with the Topstitch brush settings">Stitch along path</button>')
      .addEventListener('click', () => tools.direct.stitchAlongPath())
    slider('Distance', 'opt-distance', sp.distance, 0, 30, 'px', v => { sp.distance = v })
    select('Side', 'opt-side', sp.side, [[1, 'Left'], [-1, 'Right']], v => { sp.side = Number(v) })
  }
  if (t.id === 'move' || t.id === 'direct') {
    add('<button id="opt-transform" class="text" title="Free Transform: move, scale, rotate (T, or Ctrl/Cmd+T)">Free Transform</button>')
      .addEventListener('click', ftStart)
    add('<button id="opt-turn" class="text" title="The Turn: copies turned around a pivot, layered (Shift+T)">The Turn</button>')
      .addEventListener('click', () => turn.start())
  }
  if (t.id === 'pen') {
    const b = add(`<button id="opt-fill" class="text" aria-pressed="${state.pen.fill}" title="Fill closed shapes with the current colour">Fill</button>`)
    b.addEventListener('click', () => { state.pen.fill = !state.pen.fill; renderOptions() })
  }
  if (['brush', 'hover', 'eraser', 'pen', 'direct'].includes(t.id)) {
    add('<span class="sep"></span>')
    const title = t.id === 'direct' ? 'Symmetry: a point moves its mirror partner in the same path (a path crossing the centre line)'
      : 'Butterfly symmetry: mirror across the vertical centre line'
    const b = add(`<button id="opt-symmetry" class="text" aria-pressed="${state.symmetry}" title="${title}">⟷ Symmetry</button>`)
    b.addEventListener('click', () => { state.symmetry = !state.symmetry; pickingLine = false; refreshCursor(); renderOptions() })
    if (state.symmetry && t.id !== 'direct') {
      const S = state.sym, modes = add('<div class="seg" role="group" aria-label="Symmetry mode"></div>')
      for (const [m, label, tip] of [['centre', 'Centre line', 'Across the upright centre line (the scope\'s, else the sheet\'s); pairs stay linked'],
        ['follow', 'Follow', 'Across a line you pick, following its curve (Alt-click a stroke)'], ['around', 'Around', 'Copies round the centre, pointing every way'],
        ['angled', 'Angled', 'Across a straight line through the centre, at an angle']]) {
        const mb = document.createElement('button'); mb.id = `opt-sym-${m}`; mb.textContent = label; mb.title = tip; mb.setAttribute('aria-pressed', String(S.mode === m))
        mb.addEventListener('click', () => { S.mode = m; pickingLine = m === 'follow' && !findByUid(S.line); saveBrushes(); refreshSymGuide(); renderOptions()
          if (pickingLine) say('Follow: click the line to mirror across (a trunk, a branch, a seam). Alt-click switches it later.') })
        modes.appendChild(mb)
      }
      if (S.mode === 'follow') {
        const pick = add(`<button id="opt-sym-pick" class="text" aria-pressed="${pickingLine}" title="Click, then click a stroke or pen path to mirror across (or Alt-click one any time)">${findByUid(S.line) ? 'Pick another line' : 'Pick line'}</button>`)
        pick.addEventListener('click', () => { pickingLine = !pickingLine; renderOptions(); if (pickingLine) say('Click the line to mirror across.') })
      }
      if (S.mode === 'around') {
        slider('Copies', 'opt-sym-spokes', S.spokes, 2, 24, '', v => { S.spokes = v; refreshSymGuide(); saveBrushes() })
        toggle('opt-sym-kaleido', 'Kaleidoscope', S.kaleido, 'Mirror every other copy, as a kaleidoscope does', () => { S.kaleido = !S.kaleido; saveBrushes(); refreshSymGuide() })
      }
      if (S.mode === 'angled') slider('Angle', 'opt-sym-angle', S.angle, -90, 90, '°', v => { S.angle = v; refreshSymGuide(); saveBrushes() })
    }
  }
  if (t.id === 'bucket') {
    const b = state.bucket, keep = () => saveBrushes()
    select('Mode', 'opt-bk-mode', b.mode, BUCKET_MODES, v => { b.mode = v; keep() })
    slider('Opacity', 'opt-bk-opacity', b.opacity, 1, 100, '%', v => { b.opacity = v; keep() })
    slider('Tolerance', 'opt-bk-tolerance', b.tolerance, 0, 255, '', v => { b.tolerance = v; keep() })
    toggle('opt-bk-contiguous', 'Contiguous', b.contiguous, 'Fill only the area joined to where you click', () => { b.contiguous = !b.contiguous; keep() })
    toggle('opt-bk-all', 'All Layers', b.allLayers, 'Find the edges in every visible layer, not just the active one', () => { b.allLayers = !b.allLayers; keep() })
  }
  if (t.id === 'scope') {
    add(`<span class="readout">${doc.scope ? `${doc.scope.w} × ${doc.scope.h} px` : 'No scope set'}</span>`)
    const fit = add('<button id="opt-scope-fit" class="text" title="Fit the view to the scope (Ctrl/Cmd+0)">Fit view</button>')
    fit.disabled = !doc.scope; fit.addEventListener('click', fitView)
    const clear = add('<button id="opt-scope-clear" class="text" title="Remove the scope (X, or Shift+X from any tool)">Clear scope</button>')
    clear.disabled = !doc.scope; clear.addEventListener('click', () => { clearScope(); renderOptions() })
  }
  if (t.id === 'hand' || t.id === 'zoom') {
    add('<button id="opt-fit" class="text" title="Fit the view (Ctrl/Cmd+0)">Fit</button>').addEventListener('click', fitView)
    add('<button id="opt-100" class="text" title="Actual size (Ctrl/Cmd+1)">100%</button>').addEventListener('click', actualSize)
  }
  add('<span class="sep"></span>')
  add(`<span class="hint">${t.hint}</span>`)
}

// ---- UI: colour panel ------------------------------------------------------------------------
function setColor(css) {
  const c = new paper.Color(css)
  state.color = c.toCSS(true)
  state.recent = [state.color, ...state.recent.filter(x => x !== state.color)].slice(0, 10)
  saveBrushes()
  renderColor(); renderTools(); layout?.sync()
  if (is3d) { studio.setColor(state.color); return }
  // Recolour what is selected, as Illustrator does.
  const items = selection.length ? selection : directPath ? [directPath] : []
  if (items.length) {
    for (const it of items) {
      const owner = fx.ownerOf(it)
      if (owner) { fx.recolor(owner, state.color); if (owner.data.twin) syncTwin(owner); continue }
      if (FILLED_KINDS.has(it.data.kind) || (it.fillColor && !it.strokeColor)) it.fillColor = state.color
      else { it.strokeColor = state.color; if (it.fillColor) it.fillColor = state.color }
      if (it.data.twin) syncTwin(it)
    }
    commit()
  }
}

function renderColor() {
  const panel = $('colorPanel')
  panel.innerHTML = `
    <div class="colorRow">
      <input type="color" id="colorInput" value="${state.color}" aria-label="Colour picker">
      <input type="text" id="hexInput" value="${state.color}" maxlength="7" aria-label="Hex colour" spellcheck="false">
    </div>
    <div class="swatches" id="swatches"></div>
    ${state.recent.length ? '<span class="swatchLabel">Recent</span><div class="swatches" id="recent"></div>' : ''}`
  const fill = (id, list) => {
    const box = $(id); if (!box) return
    for (const css of list) {
      const b = document.createElement('button')
      b.style.background = css; b.title = css; b.setAttribute('aria-label', `Colour ${css}`)
      b.addEventListener('click', () => setColor(css))
      box.appendChild(b)
    }
  }
  fill('swatches', SWATCHES); fill('recent', state.recent)
  $('colorInput').addEventListener('change', e => setColor(e.target.value))
  $('hexInput').addEventListener('change', e => {
    const v = e.target.value.trim()
    if (/^#?[0-9a-f]{6}$/i.test(v)) setColor(v.startsWith('#') ? v : `#${v}`)
    else e.target.value = state.color
  })
}

// ---- UI: layers panel ------------------------------------------------------------------------
// Rows top to bottom are layers top to bottom. A group (folder) holds layers; its eye, lock,
// opacity and blend apply to everything inside. Drag rows to reorder or to drop into a group;
// Alt-click a row to select its contents with Move.
const BLENDS = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten']]
const rowTarget = () => activeGroup || activeLayer
let dragRow = null

function layerRow(layer, depth) {
  const li = document.createElement('li')
  const group = isGroup(layer)
  li.className = [layer === rowTarget() ? 'active' : '', group ? 'group' : '', depth ? 'inside' : ''].join(' ').trim()
  li.draggable = true
  li.dataset.uid = layer.data.uid
  const blend = layer.blendMode && layer.blendMode !== 'normal' ? BLENDS.find(([v]) => v === layer.blendMode)?.[1] : ''
  li.innerHTML = `
    ${group ? `<button class="twisty" title="${layer.data.collapsed ? 'Open' : 'Close'} group" aria-label="Open or close group">${layer.data.collapsed ? '▸' : '▾'}</button>` : ''}
    <button class="vis ${layer.visible ? '' : 'off'}" title="${layer.visible ? 'Hide' : 'Show'} ${group ? 'group' : 'layer'}" aria-label="Toggle visibility">${icon('eye', 16)}</button>
    <button class="lock ${layer.locked ? '' : 'off'}" title="${layer.locked ? 'Unlock' : 'Lock'} ${group ? 'group' : 'layer'}" aria-label="Toggle lock">${icon('lock', 16)}</button>
    ${group ? `<span class="folder">${icon('folder', 16)}</span>` : '<canvas class="thumb" width="72" height="54" aria-hidden="true"></canvas>'}
    <span class="name"></span>${blend ? `<span class="tag">${blend}</span>` : ''}${layer.data.turn ? `<span class="tag turn" title="The Turn${layer.data.turn.live ? ': Live, the copies follow the original' : ''}">${layer.data.turn.live ? 'Live' : 'Turn'}</span>${layer.data.turn.live ? '<button class="detach" title="Make the copies ordinary layers you can edit">Detach</button>' : ''}` : ''}`
  li.querySelector('.name').textContent = layer.name
  li.querySelector('.detach')?.addEventListener('click', ev => { ev.stopPropagation(); turn.detach(layer) })
  li.querySelector('.twisty')?.addEventListener('click', ev => { ev.stopPropagation(); layer.data.collapsed = !layer.data.collapsed; refresh() })
  li.querySelector('.vis').addEventListener('click', ev => { ev.stopPropagation(); layer.visible = !layer.visible; commit() })
  li.querySelector('.lock').addEventListener('click', ev => { ev.stopPropagation(); layer.locked = !layer.locked; commit() })
  li.addEventListener('click', ev => {
    if (group) {
      activeGroup = layer
      if (groupOf(activeLayer) !== layer && subLayers(layer).length) activeLayer = subLayers(layer).at(-1)
    } else { activeGroup = null; activeLayer = layer }
    clearSelection()
    if (ev.altKey) selectLayerContents(layer)
    refresh()
  })
  li.querySelector('.name').addEventListener('dblclick', () => {
    const input = document.createElement('input')
    input.value = layer.name; input.setAttribute('aria-label', `${group ? 'Group' : 'Layer'} name`)
    li.querySelector('.name').replaceWith(input); input.focus(); input.select()
    const done = () => { const v = input.value.trim(); if (v && v !== layer.name) { layer.name = v; commit() } else refresh() }
    input.addEventListener('blur', done)
    input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = layer.name; input.blur() } })
  })
  // drag to reorder: the top third drops above, the bottom third below, the middle of a group into it
  const where = ev => {
    const r = li.getBoundingClientRect(), f = (ev.clientY - r.top) / r.height
    if (group && !isGroup(dragRow) && f > 0.3 && f < 0.7) return 'into'
    return f < 0.5 ? 'above' : 'below'
  }
  li.addEventListener('dragstart', ev => { dragRow = layer; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', layer.name) })
  li.addEventListener('dragend', () => { dragRow = null })
  li.addEventListener('dragover', ev => { if (!dragRow || dragRow === layer) return; ev.preventDefault(); li.dataset.drop = where(ev) })
  li.addEventListener('dragleave', () => { delete li.dataset.drop })
  li.addEventListener('drop', ev => {
    ev.preventDefault(); delete li.dataset.drop
    if (dragRow) moveLayerTo(dragRow, layer, where(ev))
    dragRow = null
  })
  return li
}

function renderLayers() {
  const list = $('layerList')
  list.innerHTML = ''
  for (const top of contentLayers().slice().reverse()) {
    list.appendChild(layerRow(top, 0))
    if (isGroup(top) && !top.data.collapsed) for (const sub of subLayers(top).reverse()) list.appendChild(layerRow(sub, 1))
  }
  scheduleThumbs()

  const target = rowTarget()
  const op = $('layerOpacity')
  const pct = Math.round((target?.opacity ?? 1) * 100)
  op.innerHTML = `<label for="layerOpacityInput">Opacity <input type="range" id="layerOpacityInput" min="0" max="100" value="${pct}"><span>${pct}%</span></label>
    <label for="layerBlend">Blend <select id="layerBlend">${BLENDS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`
  const input = op.querySelector('input'), label = op.querySelector('span')
  input.addEventListener('input', () => { if (target) target.opacity = input.value / 100; label.textContent = `${input.value}%` })
  input.addEventListener('change', commit)
  const blend = $('layerBlend')
  blend.value = target?.blendMode || 'normal'
  blend.addEventListener('change', () => { if (target) { target.blendMode = blend.value; commit() } blend.blur() })

  const buttons = $('layerButtons')
  if (!buttons.childElementCount) {
    const make = (id, name, title, fn) => {
      const b = document.createElement('button'); b.id = id; b.innerHTML = icon(name, 16); b.title = title
      b.setAttribute('aria-label', title); b.addEventListener('click', fn); buttons.appendChild(b)
    }
    make('layerNew', 'plus', 'New layer', () => { activeGroup = null; addLayer(layerNameSuggestion('Layer')); commit() })
    make('layerDuplicate', 'duplicate', 'Duplicate layer', duplicateLayer)
    make('layerGroup', 'folder', 'Group layer (or ungroup a group)', groupLayer)
    make('layerMerge', 'merge', 'Merge down', mergeDown)
    make('layerTurn', 'turn', 'The Turn: turned copies of this layer\'s design (Shift+T)', () => turn.start())
    make('layerUp', 'up', 'Move layer up', () => moveLayer(1))
    make('layerDown', 'down', 'Move layer down', () => moveLayer(-1))
    make('layerDelete', 'trash', 'Delete layer', deleteLayer)
  }
  $('layerGroup').title = activeGroup ? 'Ungroup' : 'Group layer'
  $('layerMerge').disabled = !!activeGroup || !layerBelow(activeLayer)
}

// The layer directly below in the same group (or at the top level), if it is a layer.
function layerBelow(layer) {
  if (!layer) return null
  const below = layer.previousSibling
  return below && below.data?.content && !isGroup(below) ? below : null
}

function selectLayerContents(layer) {
  const items = (isGroup(layer) ? subLayers(layer) : [layer]).filter(l => shown(l) && !lockedNow(l)).flatMap(l => l.children)
  if (state.tool !== 'move') setTool('move')
  select(items)
  say(items.length ? `Selected ${items.length} item${items.length === 1 ? '' : 's'} on ${layer.name}. Drag to move, T to transform.` : `${layer.name} is empty.`)
}

function moveLayerTo(layer, target, where) {
  if (layer === target || groupOf(target) === layer && isGroup(layer)) return
  if (isGroup(layer) && groupOf(target)) target = groupOf(target)        // groups don't go in groups
  if (layer === target) return
  if (where === 'into') target.addChild(layer)
  else if (where === 'above') layer.insertAbove(target)
  else layer.insertBelow(target)
  overlay.bringToFront()
  if (!isGroup(layer)) { activeLayer = layer; activeGroup = null } else activeGroup = layer
  commit()
}

function moveLayer(dir) {
  const row = rowTarget(); if (!row) return
  const siblings = row.parent.children.filter(c => c.data?.content)
  const j = siblings.indexOf(row) + dir
  if (j < 0 || j >= siblings.length) return
  if (dir > 0) row.insertAbove(siblings[j]); else row.insertBelow(siblings[j])
  commit()
}

function deleteLayer() {
  const row = rowTarget(); if (!row) return
  const below = row.previousSibling?.data?.content ? row.previousSibling : null
  for (const it of row.getItems({ match: () => true })) if (it.data?.twin) unlinkTwin(it)
  row.remove()
  activeGroup = null
  const left = leafLayers()
  activeLayer = (below && (isGroup(below) ? subLayers(below).at(-1) : below)) || left.at(-1) ||
    addLayer('Layer 1', contentLayers().at(-1) || boardLayer)
  clearSelection()
  commit()
}

// A copy of the layer (or group) just above it. Mirrored pairs stay paired within the copy.
function duplicateLayer() {
  const row = rowTarget(); if (!row) return
  const copy = row.clone()
  copy.name = `${row.name} copy`
  const items = [copy, ...copy.getItems({ match: () => true })]
  const fresh = new Map(items.filter(it => it.data?.uid).map(it => [it.data.uid, nextUid()]))
  for (const it of items) {
    if (!it.data?.uid) continue
    it.data = { ...it.data, uid: fresh.get(it.data.uid) }
    if (it.data.twin) { if (fresh.has(it.data.twin)) it.data.twin = fresh.get(it.data.twin); else delete it.data.twin }
  }
  if (isGroup(copy)) activeGroup = copy; else { activeLayer = copy; activeGroup = null }
  overlay.bringToFront()
  commit()
  say(`Duplicated ${row.name}.`)
}

// Moves the layer's items into the layer below, keeping each item's look (the layer's
// opacity and blend mode move onto the items).
function mergeDown() {
  const layer = activeLayer, below = layerBelow(layer)
  if (activeGroup || !below) { say('Merge down needs a layer directly below, in the same group.'); return }
  for (const it of layer.children.slice()) {
    it.opacity *= layer.opacity
    if (layer.blendMode !== 'normal' && it.blendMode === 'normal') it.blendMode = layer.blendMode
    if (!layer.visible) it.visible = false
    below.addChild(it)
  }
  layer.remove()
  activeLayer = below
  clearSelection()
  commit()
  say(`Merged ${layer.name} into ${below.name}.`)
}

// Group: put the active layer in a new group. With a group picked: ungroup it.
function groupLayer() {
  if (activeGroup) {
    const g = activeGroup
    for (const sub of subLayers(g)) {
      sub.opacity *= g.opacity
      if (!g.visible) sub.visible = false
      if (g.locked) sub.locked = true
      if (g.blendMode !== 'normal' && sub.blendMode === 'normal') sub.blendMode = g.blendMode
      sub.insertBelow(g)
    }
    g.remove(); activeGroup = null
    commit(); say('Ungrouped.')
    return
  }
  const layer = activeLayer; if (!layer) return
  if (groupOf(layer)) { say('This layer is already in a group. Drag it out first, or pick the group to ungroup it.'); return }
  const g = new paper.Layer({ name: layerNameSuggestion('Group'), insert: false })
  g.data = { content: true, layerGroup: true, uid: nextUid() }
  g.insertAbove(layer)
  g.addChild(layer)
  activeGroup = g
  overlay.bringToFront()
  commit()
  say(`${layer.name} is in ${g.name}. Drag more layers onto the group to add them.`)
}

// Thumbnails: a small picture of each layer, at most every 300 ms.
let thumbTimer = 0
function scheduleThumbs() {
  if (thumbTimer) return
  thumbTimer = setTimeout(() => { thumbTimer = 0; drawThumbs() }, 300)
}

// All thumbnails share one framing: the whole drawing (so fine lines stay visible), else the sheet.
function drawThumbs() {
  const b = contentBounds()
  const a = b ? roundRect(b.expand(Math.max(b.width, b.height) * 0.08)) : exportArea()
  for (const canvas of document.querySelectorAll('#layerList canvas.thumb')) {
    const layer = leafLayers().find(l => l.data.uid === canvas.closest('li').dataset.uid)
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height)
    if (!layer || !layer.children.length) continue
    const k = Math.min(canvas.width / a.w, canvas.height / a.h)
    const ox = (canvas.width - a.w * k) / 2, oy = (canvas.height - a.h * k) / 2
    const was = [layer.visible, layer.opacity]
    layer.visible = true; layer.opacity = 1          // a hidden layer still shows what it holds
    try {
      const raster = layer.rasterize({ resolution: 72 * k * 2, insert: false })
      const b = layer.strokeBounds
      if (raster.canvas && raster.width > 0) g.drawImage(raster.canvas, ox + (b.x - a.x) * k, oy + (b.y - a.y) * k, b.width * k, b.height * k)
    } catch (_) { /* an empty or huge layer: leave the thumbnail blank */ }
    [layer.visible, layer.opacity] = was
  }
}

// ---- UI: Effects panel (fxpanel.js) ---------------------------------------------------------------
// Effects go on the brush (its preset), on the selection (each stroke wears them), or on the layer.
let fxPanel = null
const repaint = item => item._changed(1)      // Paper: redraw (data changed, not geometry)
const selectedTops = () => (selection.length ? selection : directPath ? [topItem(directPath)] : []).filter(it => it.isInserted())
const fxContext = {
  say, ink: () => state.color,
  brush: () => { const name = state.brush.preset; return { label: PRESETS[name].name, list: state.presets[name].fx } },
  setBrush(list) { state.presets[state.brush.preset].fx = fx.copyFx(list); renderOptions() },
  selection: selectedTops,
  selectionFx: () => selectedTops().find(fx.isFx)?.data.fx || [],
  // Each picked item wears the list (a plain stroke becomes a group; an empty list takes it off).
  setSelection(list, final) {
    const swapped = new Map()
    for (const it of selectedTops()) {
      if (!it.isInserted()) continue
      const next = fx.setFx(it, list, { draft: !final })
      if (next !== it) swapped.set(it, next)
      if (next.data.twin) syncTwin(next)
    }
    const now = it => swapped.get(it) || (it.isInserted() ? it : findByUid(it.data.uid))
    if (selection.length) { const keep = selection.map(now).filter(Boolean); select(keep) }
    else if (directPath && swapped.has(directPath)) directPath = swapped.get(directPath)
    if (spineEdit && swapped.has(spineEdit.item)) spineEdit.item = swapped.get(spineEdit.item)
    if (final) commit()
  },
  layer: () => { const l = rowTarget(); return l ? { label: l.name, list: l.data.layerFx } : null },
  setLayer(list, final) {
    const l = rowTarget(); if (!l) return
    if (list.length) l.data.layerFx = fx.copyFx(list); else delete l.data.layerFx
    repaint(l)
    if (final) commit()
  },
  picture: () => { const t = selectedTops(); return t.length === 1 && t[0] instanceof paper.Raster ? t[0] : null },
  setAdjust(adjust, final) {
    const pic = fxContext.picture(); if (!pic) return
    if (fx.adjustNeutral(adjust)) delete pic.data.adjust; else pic.data.adjust = { ...adjust }
    repaint(pic)
    if (final) commit()
  },
}

function openFx(target) {
  if (!fxPanel) return
  if (layout?.lite) { if (!document.body.classList.contains('card-fx')) layout.openCard('fx') }
  else { $('app').classList.remove('no-panels'); setTimeout(() => view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight), 0) }
  fxPanel.show()
  if (target) { fxPanel.target = target; fxPanel.render() }
}

// ---- refresh ------------------------------------------------------------------------------------
function say(text) { $('status').textContent = text }

function refreshStatus() {
  if (is3d) return
  if (ft.active) ftDraw()
  turn.redraw()
  $('zoomLabel').textContent = `${Math.round(view.zoom * 100)}%`
  const a = exportArea()
  $('sizeLabel').textContent = doc.scope ? `Scope ${a.w} × ${a.h} px`
    : doc.mode === 'sheet' ? `Sheet ${a.w} × ${a.h} px` : 'Infinite canvas'
}

function refresh() {
  if (is3d) return
  if (symNew()) refreshSymGuide()
  renderLayers()
  fxPanel?.render()
  refreshStatus()
  const any = hasContent()
  for (const id of ['copyPng', 'copySvg', 'send']) $(id).disabled = !any
}

// ---- Export ▾ (save as a file) -------------------------------------------------------------------
// Copy stays PNG and SVG (what browsers can put on the clipboard); everything else is saved.
let exportTransparent = false

// The PDF: vector lines, grain as vector dots, and shadows and glows as pictures under them.
const pdfEffects = { blurImage: fx.blurImage, layerStyleImage: fx.layerStyleImage, dotsOf: fx.dotsOf, picture: fx.adjustedPicture }
const toPdf = ({ transparent = false } = {}) => sheetToPdf(paper, contentLayers(), exportArea(), { transparent, effects: pdfEffects })

async function saveFile(name, blob) {
  if (window.dramptSave) return window.dramptSave(name, blob)   // the test page
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const stampNow = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-')

async function exportAs(format) {
  closeExportMenu()
  const src = exportSource()
  if (!src.has()) { say('Nothing to export yet.'); return }
  say('Exporting…')
  try {
    let blob, ext = format, note
    if (is3d) {
      const out = await studio.exportFile(format)
      if (!out) { say('Nothing to export yet.'); return }
      blob = out.blob; ext = out.ext; note = out.note
    } else if (format === 'png') blob = await new Promise(async r => (await toPngCanvas({ transparent: exportTransparent })).toBlob(r, 'image/png'))
    else if (format === 'jpeg') { blob = await new Promise(async r => (await toPngCanvas()).toBlob(r, 'image/jpeg', 0.92)); ext = 'jpg' }
    else if (format === 'svg') blob = new Blob([toSvg({ transparent: exportTransparent })], { type: 'image/svg+xml' })
    else if (format === 'pdf') blob = await toPdf({ transparent: exportTransparent })
    await saveFile(`${is3d ? 'drampt-3d' : 'drampt'}-${stampNow()}.${ext}`, blob)
    say(`Exported ${src.name} as ${ext.toUpperCase()}${note ? `, ${note}` : '.'}`)
  } catch (err) {
    console.error(err)
    say(err && err.code === 'declined' ? '' : `Couldn't export as ${format.toUpperCase()}.`)
  }
}

function closeExportMenu() { $('exportMenu')?.remove() }
function openExportMenu() {
  if ($('exportMenu')) { closeExportMenu(); return }
  const menu = document.createElement('div')
  menu.id = 'exportMenu'; menu.className = 'menu'; menu.setAttribute('role', 'menu')
  const head = t => menu.insertAdjacentHTML('beforeend', `<span class="menuhead">${t}</span>`)
  const item = (id, label, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = label; b.setAttribute('role', 'menuitem'); b.addEventListener('click', fn); menu.appendChild(b) }
  if (is3d) {
    head('3D model')
    item('export-glb', 'GLB: Blender, web, AR (metres)', () => exportAs('glb'))
    item('export-obj', 'OBJ: CLO3D, Marvelous, Blender, ZBrush (mm)', () => exportAs('obj'))
    item('export-stl', 'STL: 3D printing (mm)', () => exportAs('stl'))
    item('export-usdz', 'USDZ: Apple AR, iPhone and iPad (metres)', () => exportAs('usdz'))
    head('Render')
    item('export-png', 'PNG image of this view', () => exportAs('png'))
    head('Bring in')
    item('import-model', 'Import OBJ, GLB or STL…', () => { closeExportMenu(); studio.importPicker() })
  } else {
    head(`${areaName()[0].toUpperCase()}${areaName().slice(1)}`)
    item('export-png', 'PNG', () => exportAs('png'))
    item('export-svg', 'SVG: Illustrator, Figma, Affinity', () => exportAs('svg'))
    item('export-pdf', 'PDF (vector): Illustrator, print, tech packs', () => exportAs('pdf'))
    item('export-jpeg', 'JPEG', () => exportAs('jpeg'))
    item('export-timelapse', 'Timelapse video: the sheet drawing itself', () => { closeExportMenu(); openTimelapse() })
    const t = document.createElement('label'); t.className = 'menucheck'
    t.innerHTML = `<input type="checkbox" id="export-transparent" ${exportTransparent ? 'checked' : ''}> Transparent background (PNG, SVG, PDF)`
    t.querySelector('input').addEventListener('change', e => { exportTransparent = e.target.checked })
    menu.appendChild(t)
  }
  menu.insertAdjacentHTML('beforeend', '<span class="menunote">Copy puts PNG or SVG on the clipboard; browsers can\'t copy 3D models, so those are saved as files.</span>')
  document.body.appendChild(menu)
  placeMenu(menu, layout ? layout.exportAnchor() : $('exportBtn'))
}
$('exportBtn').addEventListener('click', openExportMenu)
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#exportMenu, #exportBtn, #liteMenu')) closeExportMenu() })

// ---- video: send one into the project; the 2D sketch timelapse ------------------------------------
// A recorded video, with its first frame as the PNG (and an SVG of it), into the project.
async function sendVideo({ video, ext, poster }) {
  const img = await createImageBitmap(poster)
  const png = await toBase64(poster)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${img.width}" height="${img.height}" viewBox="0 0 ${img.width} ${img.height}">` +
    `<image width="${img.width}" height="${img.height}" xlink:href="data:image/png;base64,${png}"/></svg>`
  const res = await fetch('/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ png, svg, note: $('note').value, video: await toBase64(video), videoExt: ext }) })
  if (!res.ok) throw new Error(String(res.status))
  $('note').value = ''
  return res.json()
}

// The sheet drawing itself: strokes appear in the order they were drawn (layer by layer,
// bottom up), each brush stroke growing along its spine, a mirrored pair together; pen
// paths draw along their length; pictures and anything else fade in. Then a hold.
function timelapseStrokes() {
  const list = []
  for (const layer of leafLayers()) {
    if (!shown(layer)) continue
    const items = layer.children.slice(), used = new Set()
    for (const it of items) {
      if (used.has(it)) continue
      const twin = it.data?.twin ? items.find(x => x.data?.uid === it.data.twin && !used.has(x)) : null
      used.add(it); if (twin) used.add(twin)
      const len = it.data?.spine ? spinePath(it.data.spine).length : it instanceof paper.Path ? it.length : it.bounds.width + it.bounds.height
      list.push({ items: twin ? [it, twin] : [it], weight: Math.max(30, len) })
    }
  }
  return list
}

// The part of an item drawn so far (f from 0 to 1), as a detached item, or null.
function partOf(item, f) {
  if (f >= 1) return item.clone({ insert: false })
  if (f <= 0) return null
  const spine = item.data?.spine
  if (spine) {
    const path = spinePath(spine), length = path.length
    if (length > 1) {
      path.splitAt(length * f)
      const widths = path.segments.map((_, i) => spine.w[Math.min(i, spine.w.length - 1)])   // (the new end takes the next anchor's width)
      const part = strokeFromSpine(spineFromPath(spine, path, widths), colorOf(item))
      if (part) return fx.isFx(item) ? fx.dress(part, { ...item.data }, { draft: true }) : part
    }
  }
  const c = item.clone({ insert: false })
  if (c instanceof paper.Path && c.strokeColor && !c.fillColor && c.length > 0) { c.dashArray = [c.length * f, c.length + 1]; return c }
  c.opacity *= f
  return c
}

const TIMELAPSE_SIZES = { sheet: 'The sheet\'s shape', '9:16': '9:16 Reels, TikTok, Stories', '4:5': '4:5 Instagram feed', '1:1': '1:1 Square', '16:9': '16:9 Wide' }
function timelapseSize(kind, draft) {
  const a = exportArea()
  let [w, h] = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] }[kind] ||
    (a.w >= a.h ? [1920, Math.round(1920 * a.h / a.w)] : [Math.round(1440 * a.w / a.h), 1440])
  if (draft) { w /= 2; h /= 2 }
  return [Math.round(w / 2) * 2, Math.round(h / 2) * 2]
}

let timelapseRun = null
function openTimelapse() {
  if (!hasContent()) { say('Draw something first.'); return }
  $('timelapse')?.remove()
  const el = document.createElement('div'); el.id = 'timelapse'; el.className = 'ask video'
  el.innerHTML = `<h3>Timelapse video</h3>
    <p class="note">${areaName()[0].toUpperCase()}${areaName().slice(1)} draws itself, stroke by stroke, in the order you drew it.</p>
    <label class="prop">Size <select id="tl-size">${Object.entries(TIMELAPSE_SIZES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label class="prop">Length <span><input type="range" id="tl-length" min="4" max="30" value="10"> <span id="tl-length-val">10 s</span></span></label>
    <label class="prop">Frames per second <select id="tl-fps"><option>30</option><option>60</option></select></label>
    <label class="prop"><span>Draft (half size, quick)</span><input type="checkbox" id="tl-draft"></label>
    <div class="progress" hidden><div class="bar"></div><span class="label"></span></div>
    <div class="result" hidden></div>
    <div class="ask-buttons"><button class="text" id="tl-close">Close</button><button class="primary" id="tl-record">● Record</button></div>`
  $('stageWrap').appendChild(el)
  el.querySelector('#tl-length').addEventListener('input', e => { el.querySelector('#tl-length-val').textContent = `${e.target.value} s` })
  el.querySelector('#tl-close').addEventListener('click', () => { if (timelapseRun) timelapseRun.cancel = true; el.remove() })
  el.querySelector('#tl-record').addEventListener('click', async () => {
    const [w, h] = timelapseSize(el.querySelector('#tl-size').value, el.querySelector('#tl-draft').checked)
    const fps = Number(el.querySelector('#tl-fps').value), seconds = Number(el.querySelector('#tl-length').value)
    const bar = el.querySelector('.progress'), button = el.querySelector('#tl-record')
    bar.hidden = false; button.disabled = true
    let out = null
    try {
      out = await recordTimelapse({ width: w, height: h, fps, seconds }, (i, n) => {
        bar.querySelector('.bar').style.width = `${(i / n * 100).toFixed(1)}%`; bar.querySelector('.label').textContent = `Frame ${i} of ${n}`
      })
    } catch (err) { console.error(err); say('The timelapse couldn\'t be made in this browser.') }
    bar.hidden = true; button.disabled = false
    if (!out) return
    const box = el.querySelector('.result'); box.hidden = false
    const url = URL.createObjectURL(out.blob)
    box.innerHTML = `<video src="${url}" controls muted playsinline></video>
      <p class="note">${out.ext.toUpperCase()}, ${(out.blob.size / 1048576).toFixed(1)} MB.</p>
      <div class="ask-buttons"><button class="text" id="tl-save">Save video</button>${window.dramptSend ? '' : '<button class="primary" id="tl-send">Send</button>'}</div>`
    box.querySelector('video').play().catch(() => {})
    box.querySelector('#tl-save').addEventListener('click', () => saveFile(`drampt-timelapse-${stampNow()}.${out.ext}`, out.blob))
    box.querySelector('#tl-send')?.addEventListener('click', async () => {
      try { await sendVideo({ video: out.blob, ext: out.ext, poster: out.poster }); say('Sent: the timelapse and its last frame are in your project.') }
      catch (_) { say('Not sent: is Claude Code still open? Save video keeps a copy.') }
    })
    window.drampt.lastVideo = out
  })
}

// Renders each frame of the timelapse (an SVG of what's drawn so far) and encodes it.
async function recordTimelapse({ width, height, fps, seconds }, progress) {
  const strokes = timelapseStrokes(), totalWeight = strokes.reduce((t, s) => t + s.weight, 0)
  const hold = Math.min(2, seconds * 0.2), drawTime = seconds - hold, frames = Math.round(seconds * fps)
  const area = exportArea()
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
  const g = canvas.getContext('2d')
  const k = Math.min(width / area.w, height / area.h)
  timelapseRun = { cancel: false }
  const draw = async i => {
    const t = i / fps, budget = Math.min(1, t / drawTime) * totalWeight
    let acc = 0
    const progressOf = new Map()
    for (const s of strokes) {
      const f = Math.max(0, Math.min(1, (budget - acc) / s.weight))
      for (const it of s.items) progressOf.set(it, f)
      acc += s.weight
    }
    const svg = toSvg({ pick: item => partOf(item, progressOf.get(item) ?? 1) })
    const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
    g.fillStyle = '#fff'; g.fillRect(0, 0, width, height)
    g.drawImage(img, (width - area.w * k) / 2, (height - area.h * k) / 2, area.w * k, area.h * k)
  }
  let poster = null, out = null
  try {
    const writer = await createVideoWriter({ width, height, fps })
    if (writer) {
      for (let i = 0; i < frames; i++) {
        if (timelapseRun.cancel) { writer.cancel(); return null }
        await draw(i)
        await writer.add(canvas, i)
        if (i % 5 === 0) progress(i, frames)
      }
      progress(frames, frames)
      out = await writer.finish()
    } else {
      out = await recordLive(canvas, { fps, frames, shouldStop: () => timelapseRun.cancel, play: async i => { await draw(i); progress(i, frames) } })
      if (timelapseRun.cancel) return null
    }
    poster = await new Promise(r => canvas.toBlob(r, 'image/png'))   // the finished sheet
  } finally { timelapseRun = null }
  return { ...out, poster }
}

// ---- 2D / 3D ----------------------------------------------------------------------------------------
// The 3D studio (studio3d.js and three.js) loads the first time you switch to it.
let studio = null
let is3d = false

// The line of a 2D item, for 3D: a brush stroke's spine (the line you drew, not the outline of
// its ink, which for an open stroke is a thin sliver), else the outline of its largest path.
// { pts: [[x, y]] in sheet points, closed }
function lineOf(item) {
  const spine = topItem(item).data?.spine || item.data?.spine
  let path
  if (spine?.segs?.length > 1) path = spinePath(spine)
  else {
    path = fx.bodyOf(item)
    if (path instanceof paper.Group) {
      const paths = path.getItems({ match: it => it instanceof paper.Path || it instanceof paper.CompoundPath })
      path = paths.sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0]
    }
    if (path instanceof paper.CompoundPath) path = [...path.children].sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0]
    if (!(path instanceof paper.Path)) return null
    path = path.clone({ insert: false })
  }
  const closed = path.closed
  path.flatten(2)
  const pts = path.segments.map(seg => [Math.round(seg.point.x * 10) / 10, Math.round(seg.point.y * 10) / 10])
  return pts.length >= 2 ? { pts, closed } : null
}
const fewer = pts => { if (pts.length > 160) { const k = Math.ceil(pts.length / 160); pts = pts.filter((_, i) => i % k === 0) } return pts.length >= 3 ? pts : null }
// The closed outline of a 2D item as sheet points, for 3D's "From your drawing".
function shapePointsOf(item) {
  const line = lineOf(item)
  return line ? fewer(line.pts) : null
}
// Open strokes (an outline drawn in several) joined end to end into one closed outline.
function joinedPointsOf(items) {
  const lines = items.map(lineOf)
  if (lines.length < 2 || lines.some(l => !l || l.closed)) return null
  return fewer(joinLines(lines.map(l => l.pts), (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])))
}

const studio3dContext = () => ({
  $, say,
  openPanelAt: (x, y, via) => extend?.openAt(x, y, via),
  keysRow: () => keysRow(),
  arrows, arrowAxis, arrowsNews, sampleWave, reach,
  swatches: () => SWATCHES, recent: () => state.recent, pickColor: c => setColor(c),
  panelsChanged: () => extend?.refresh(),
  getColor: () => state.color,
  fingersDraw: () => !fingersNavigate(),
  steady, joinLines,
  scopeAspect: () => doc.scope ? doc.scope.w / doc.scope.h : null,
  // The selected shape; or, with several open strokes selected, the outline they make end to end
  // (its uid names them all, joined with +, so Rebuild joins them again).
  pick2DShape() {
    const joined = selection.length > 1 && joinedPointsOf(selection)
    if (joined) {
      for (const item of selection) if (!item.data.uid) item.data.uid = nextUid()
      return { uid: selection.map(item => item.data.uid).join('+'), points: joined, joined: selection.length }
    }
    const item = selection[0] || (directPath ? topItem(directPath) : null)
    if (!item) return null
    const points = shapePointsOf(item)
    if (!points) return null
    if (!item.data.uid) item.data.uid = nextUid()
    return { uid: item.data.uid, points }
  },
  find2DShape(uid) {
    const items = String(uid).split('+').map(findByUid)
    if (items.some(i => !i)) return null
    return items.length > 1 ? joinedPointsOf(items) : shapePointsOf(items[0])
  },
  // The selected 2D drawing as a picture (ink on transparent), for 3D Relief's "Use as stamp".
  pick2DStamp() {
    const items = selection.length ? selection : directPath ? [topItem(directPath)] : []
    if (!items.length) return null
    const group = new paper.Group({ children: items.map(i => i.clone({ insert: false })), insert: false })
    const b = group.strokeBounds
    const raster = group.rasterize({ resolution: 72 * Math.min(4, 256 / Math.max(b.width, b.height, 1)), insert: false })
    const n = (stampCount = stampCount + 1)
    return { canvas: raster.canvas, name: `Drawing ${n}` }
  },
  // Every selected 2D item that has a closed outline, in the order selected (for Loft).
  pick2DShapes() {
    return selection.map(item => ({ item, points: shapePointsOf(item) })).filter(s => s.points)
      .map(({ item, points }) => { if (!item.data.uid) item.data.uid = nextUid(); return { uid: item.data.uid, points } })
  },
  saveFile: (name, blob) => saveFile(name, blob),
  canSendVideo: () => !window.dramptSend,      // (the test page can send pictures only)
  sendVideo: v => sendVideo(v),
  async placeImageIn2D(blob) {
    await set3D(false)
    await placeRaster(blob, true)
    say('The 3D view is on a new layer: draw over it. Switch back with 3D in the top bar.')
  },
})

async function set3D(on) {
  if (on === is3d) return
  if (on) {
    finishPen()
    if (ft.active) ftCommit()
    if (turn.active) turn.apply()
    if (state.tool === 'hover') tools.hover.stop()
    say('Loading 3D…')
    try {
      const mod = window.drampt3dModule || await import('./studio3d.js')
      studio ??= mod.mount(studio3dContext())
    } catch (err) {
      say('3D could not start here (it needs WebGL). Staying in 2D.')
      console.error(err)
      return
    }
    is3d = true
  } else {
    studio?.hide()
    is3d = false
  }
  $('app').classList.toggle('is3d', is3d)
  $('stage').hidden = is3d; $('stage3d').hidden = !is3d
  $('panelLayers').hidden = is3d; $('panelFx').hidden = is3d; $('panel3d').hidden = !is3d
  $('mode2d').setAttribute('aria-pressed', String(!is3d)); $('mode3d').setAttribute('aria-pressed', String(is3d))
  try { localStorage.setItem('drampt.mode', is3d ? '3d' : '2d') } catch (_) { /* fine */ }
  if (is3d) {
    for (const id of ['copyPng', 'copySvg', 'send']) $(id).disabled = false
    studio.show()
    say('3D studio. ＋ Add (Shift+A) a shape, a dress form, or a form from your drawing.')
  } else {
    view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight)
    renderTools(); renderOptions(); refresh(); refreshCursor()
  }
  layout?.sync()
  extend?.refresh()
}

$('mode2d').addEventListener('click', () => set3D(false))
$('mode3d').addEventListener('click', () => set3D(true))

// ---- top bar --------------------------------------------------------------------------------------
$('copyPng').addEventListener('click', copyPng)
$('copySvg').addEventListener('click', copySvg)
$('send').addEventListener('click', send)
$('note').addEventListener('keydown', e => { if (e.key === 'Enter') send() })
$('modeSheet').addEventListener('click', () => setMode('sheet'))
$('modeInfinite').addEventListener('click', () => setMode('infinite'))
$('cleanseBtn').addEventListener('click', () => cleanse())
$('newSheet').addEventListener('click', () => {
  finishPen(); clearSelection()
  for (const l of contentLayers()) l.remove()
  activeLayer = null; activeGroup = null
  addLayer('Layer 1', boardLayer)
  doc.scope = null
  refreshCanvas()
  commit()
  say('New sheet. Undo brings the last one back.')
})
$('togglePanels').addEventListener('click', () => {
  const app = $('app')
  if (window.innerWidth <= 760) app.classList.toggle('show-panels')
  else app.classList.toggle('no-panels')
  setTimeout(() => view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight), 0)
})
new ResizeObserver(() => {
  if (is3d) studio.resize()
  else view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight)
}).observe(wrap)

// ---- layout: Lite (the default) or Full --------------------------------------------------------------
layout = setupLayout({
  $, is3d: () => is3d, color: () => state.color,
  fit: () => { if (is3d) studio?.resize(); else { view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight); fitView() } },
  // the ⋯ menu
  menu: () => [
    ...(is3d ? [] : [
      { head: 'Sheet' },
      { id: 'more-new', label: 'New sheet', fn: () => $('newSheet').click() },
      { id: 'more-select-all', label: 'Select all (Ctrl/Cmd+A)', fn: selectAll },
      { id: 'more-cleanse', label: 'Cleanse: wipe everything drawn (Ctrl/Cmd+E, Shift+C)', fn: () => cleanse() },
      { id: 'more-turn', label: 'The Turn: turned, layered copies (Shift+T)', fn: () => turn.start() },
      ...(hasCleansed() ? [{ id: 'more-bring-back', label: 'Bring back the cleansed sheet', fn: bringBackCleansed }] : []),
      { id: 'more-sheet', label: 'Sheet (1200 × 1600 px)', checked: doc.mode === 'sheet', fn: () => setMode('sheet') },
      { id: 'more-infinite', label: 'Infinite canvas', checked: doc.mode === 'infinite', fn: () => setMode('infinite') },
    ]),
    ...(is3d ? [
      { head: 'Scene' },
      { id: 'more-select-all', label: 'Select all pieces (Ctrl/Cmd+A)', fn: selectAll },
      { id: 'more-cleanse', label: 'Cleanse: clear the pieces (Ctrl/Cmd+E, Shift+C)', fn: () => cleanse() },
      ...(studio?.hasCleansed() ? [{ id: 'more-bring-back', label: 'Bring back the cleansed scene', fn: bringBackCleansed }] : []),
    ] : []),
    { id: 'more-export', label: 'Export…', fn: () => openExportMenu() },
    ...(is3d ? [] : [
      { head: 'More tools' },
      { id: 'more-eyedropper', label: 'Eyedropper (I)', fn: () => setTool('eyedropper') },
      { id: 'more-hand', label: 'Hand (H, or hold Space)', fn: () => setTool('hand') },
      { id: 'more-zoom', label: 'Zoom (Z, or hold Z and move)', fn: () => setTool('zoom') },
    ]),
    ...(layout?.touch && !is3d ? [
      { head: layout.phone ? 'Share and import' : 'Import' },
      ...(layout.phone ? [{ id: 'more-copy-png', label: 'Copy PNG', fn: copyPng }, { id: 'more-copy-svg', label: 'Copy SVG', fn: copySvg }] : []),   // (Copy ▾ has no room on a phone)
      { id: 'more-import', label: 'Import an image…', fn: () => pickImage(false) },
      { id: 'more-photo', label: 'Take a photo…', fn: () => pickImage(true) },
    ] : []),
    ...(layout?.touch ? [
      { head: 'Touch' },
      { id: 'more-fingers', label: 'Fingers draw too', checked: state.fingers === 'draw',
        fn: () => { state.fingers = state.fingers === 'draw' ? 'navigate' : 'draw'; saveBrushes(); say(state.fingers === 'draw' ? 'Fingers draw; two fingers still pinch and pan.' : 'Fingers move the view; the pencil draws.') } },
    ] : []),
    { head: 'View' },
    { id: 'more-focus', label: `Focus: hide the tools (${is3d ? 'Shift+Tab' : 'Tab'})`, fn: () => layout.toggleFocus() },
    { id: 'more-keys', label: 'Key map (hold Alt+Q over the canvas)', fn: () => extend.showKeyMap(true) },
    ...(layout?.phone ? [] : [{ id: 'more-full', label: 'Full layout (Photoshop style)', fn: () => layout.apply('full') }]),
  ],
  undo: () => is3d ? studio?.undo?.() : undo(),
  redo: () => is3d ? studio?.redo?.() : redo(),
})

fxPanel = setupFxPanel($('fxPanel'), fxContext)
// Brush settings are remembered: any change in the options bar or the Effects panel saves them.
for (const id of ['options', 'fxPanel']) for (const type of ['input', 'change', 'click']) $(id).addEventListener(type, saveBrushes)
$('railFx')?.addEventListener('click', () => fxPanel.show())

// ---- Alt+Q panels (extend.js) ------------------------------------------------------------------------
// Point at something and press Alt+Q (or right-click a button or row, or long-press on a touch
// screen) for its deeper options. The 2D canvas opens the current tool's panel (right-click there
// stays the brush wheel); 3D says what its canvas, tool buttons and Outliner rows open.
const PANEL_SPOTS = 'button, [role=menuitem], #outliner li, #layerList li, select, input[type=range], label'
function panelTarget(el, x, y, via) {
  if (el.closest('#brushWheel, #historyDial, .ask, .sendsheet, #brushHud, #penArrows')) return null
  if (el.closest('#stage') || el === $('stageWrap')) return is3d ? null : { key: `tool:${state.tool}`, canvas: true }
  if (el.closest('#stage3d, #frame3d')) return is3d ? studio.panelTarget(x, y, via) : null
  const near = sel => el.closest(sel)
  if (near('#tools .chip')) return { key: 'colour', anchor: near('.chip') }
  if (!is3d && near('#opt-symmetry, [id^="opt-sym-"]')) return { key: 'symmetry', anchor: near('button, label, .seg') || el }
  if (near('#exportBtn, #copyPng, #copySvg, #copyMenuBtn, #more-export, #more-copy-png, #more-copy-svg')) return { key: 'export', anchor: near('button') || el }
  if (near('#cleanseBtn, #more-cleanse, #more-bring-back')) return { key: 'cleanse', anchor: near('button') || el }
  const s3 = is3d && near('#add3d, #menu3d, [id^="view-"], #frame3dBtn')
  if (s3) return studio.panelTarget(x, y, via, s3)
  if (el.closest('#options')) return { key: is3d ? studio.toolPanelKey() : `tool:${state.tool}`, anchor: el.closest('label, button, select, .seg') || el }
  const spot = el.closest(PANEL_SPOTS)
  if (!spot) return null
  const m = spot.id?.match(/^tool-(\w+)$/)
  if (m) return { key: `tool:${m[1]}`, anchor: spot }
  if (is3d) { const t = studio.panelTarget(x, y, via, spot); if (t) return t }
  if (spot.id) return { key: `btn:${spot.id}`, anchor: spot }
  return null
}
const shownEl = el => !!el && el.getClientRects().length > 0
function panelSpec(key) {
  if (key === 'tool:brush') return is3d ? null : brushPanel()
  if (key === 'colour') return colourPanel()
  if (key === 'export') return exportPanel()
  if (key === 'cleanse') return cleansePanel()
  if (!is3d && PANELS_2D[key]) return PANELS_2D[key]()
  if (key.startsWith('tool:')) { if (is3d) return null; const t = TOOL_LIST.find(x => x.id === key.slice(5)); return t ? toolPanel(t) : null }
  if (key.startsWith('btn:')) { const el = $(key.slice(4)); return shownEl(el) ? buttonPanel(el) : null }
  return is3d ? studio.panelSpec(key) : null
}
// Any button: what it does, its key, and the button itself.
function buttonPanel(el) {
  const tip = el.title || ''
  const name = el.getAttribute('aria-label') || el.textContent.trim().replace(/\s*▾$/, '') || tip
  const keyIn = tip.match(/\(([^()]{1,14})\)\s*$/)
  return { title: name, rows: [
    { type: 'info', text: (keyIn ? tip.slice(0, keyIn.index).trim() : tip) || name, keyText: keyIn?.[1] || '' },
    { type: 'actions', actions: [{ label: 'Use it', run: () => el.click(), disabled: el.disabled }] }] }
}
// A 2D tool: what it does and its key (the richer panels come with their own rows).
function toolPanel(t) {
  return { title: t.name, rows: [
    { type: 'info', text: t.hint, keyText: t.key.toUpperCase() },
    { type: 'actions', actions: [{ label: state.tool === t.id ? 'In use' : 'Use it', disabled: state.tool === t.id, run: () => setTool(t.id) }] }] }
}
// ---- the other 2D panels (batch 8): Eraser, Touchpad mode, Pen, Move and Direct, Scope, Colour,
// Symmetry, Copy and Export, Cleanse. Each does what its menu or bar does, with a plain line each.
const PANELS_2D = {
  'tool:eraser': () => eraserPanel(),
  'tool:bucket': () => bucketPanel(),
  'tool:hover': () => touchpadPanel(),
  'tool:pen': () => penPanel(),
  'tool:move': () => arrangePanel('move'),
  'tool:direct': () => arrangePanel('direct'),
  'tool:scope': () => scopePanel(),
  symmetry: () => symmetryPanel(),
}
function bucketPanel() {
  const b = state.bucket, keep = () => { saveBrushes(); renderOptions() }
  return { title: 'Paint Bucket', rows: [
    { type: 'info', text: 'Click to fill the area of like colour with your colour. Alt-click picks a colour.', keyText: 'G' },
    { type: 'range', label: 'Tolerance', min: 0, max: 255, help: 'How different a colour can be and still be filled. 32 is Photoshop\'s default.', value: () => b.tolerance, set: v => { b.tolerance = v }, commit: keep },
    { type: 'range', label: 'Opacity', min: 1, max: 100, unit: ' %', keys: ['opacity'], help: 'How see-through the fill is.', value: () => b.opacity, set: v => { b.opacity = v }, commit: keep },
    { type: 'toggle', label: 'Contiguous', help: 'Fill only the area joined to where you click; off fills that colour everywhere.', value: () => b.contiguous, set: v => { b.contiguous = v; keep() } },
    { type: 'toggle', label: 'All Layers', help: 'Find the edges in every visible layer (line art on one layer, colour on another).', value: () => b.allLayers, set: v => { b.allLayers = v; keep() } },
    { type: 'seg', label: 'Mode', help: 'How the fill blends with what is under it.', options: BUCKET_MODES.slice(0, 4).map(([value, label]) => ({ value, label })), value: () => b.mode, set: v => { b.mode = v; keep() } },
  ] }
}
function eraserRows() {
  const e = state.eraser, keep = () => { saveBrushes(); renderOptions(); refreshRing() }
  return [
    { type: 'seg', label: 'Erases', help: 'What a stroke of the eraser takes away.', options: [
      ['area', 'Area', 'Area: cuts through strokes and shapes under it, like a real eraser.'],
      ['path', 'Path', 'Path: only the line you start on, so the lines beside it are safe.'],
      ['object', 'Object', 'Object: whatever it touches goes, whole.']].map(([value, label, help]) => ({ value, label, help })),
      value: () => e.mode, set: v => { e.mode = v; keep() } },
    { type: 'range', label: 'Size', min: 1, max: 300, unit: ' px', keys: ['size-down', 'size-up'], help: 'How wide it rubs. Alt + right-drag → ← too.',
      value: () => e.size, set: v => { e.size = v; refreshRing() }, commit: keep },
    { type: 'toggle', label: 'Pressure', keys: ['pressure'], help: 'Size follows how hard the pen presses. A mouse or touchpad draws at the Size.', value: () => e.pressure, set: v => { e.pressure = v; keep() } },
  ]
}
function eraserPanel() { return { title: 'Eraser', rows: [...eraserRows(), keysRow()] } }
function touchpadPanel() {
  const tp = state.touchpad, keep = () => { saveBrushes(); renderOptions(); refreshRing() }
  const rows = [
    { type: 'info', text: 'Your brush draws wherever the cursor goes, no button held. A click switches to erasing and back; Enter freezes and resumes; Esc freezes; hold D to lift.', keyText: 'N' },
    { type: 'actions', actions: [{ label: '↶ Undo', help: 'Takes back the last run of ink (Ctrl/Cmd+Z).', run: () => { tools.hover.split(); undo() } }, { label: '↷ Redo', help: 'Puts it back (Ctrl/Cmd+Shift+Z).', run: () => { tools.hover.split(); redo() } }] },
    { type: 'seg', label: 'Touchpad mode', help: 'Draw or erase as the cursor moves (B, E).', options: [{ value: 'draw', label: 'Draws' }, { value: 'erase', label: 'Erases' }],
      value: () => (tp.erase ? 'erase' : 'draw'), set: v => { tools.hover.split(); tp.erase = v === 'erase'; keep() } },
    { type: 'range', label: 'Steady', min: 0, max: 40, unit: ' px', help: 'Holds the ink back until the cursor settles: steadier lines from a touchpad.', value: () => tp.steady, set: v => { tp.steady = v }, commit: keep },
    { type: 'seg', label: 'Ink starts', help: 'When a new line begins.', options: [{ value: 'settle', label: 'When it settles', help: 'When the cursor settles: no stray marks as you move into place.' }, { value: 'instant', label: 'Instantly', help: 'Instantly: the line starts the moment the cursor moves.' }],
      value: () => tp.start, set: v => { tp.start = v; keep() } },
    { type: 'toggle', label: 'Trim', help: 'Drops the quick dash at the end of a line that runs off the canvas.', value: () => tp.trim, set: v => { tp.trim = v; keep() } },
  ]
  return { title: 'Touchpad mode', wide: true, rows: [...rows, ...(tp.erase ? eraserRows() : brushPanel().rows)] }
}
function penPanel() {
  const keep = () => { saveBrushes(); renderOptions() }
  return { title: 'Pen', rows: [
    { type: 'info', text: 'Click for corners, drag for curves (Alt for a one-sided handle). Click the first point to close; Backspace takes back a point; Enter or Esc finishes.', keyText: 'P' },
    { type: 'range', label: 'Stroke', min: 0.5, max: 40, step: 0.5, unit: ' px', help: 'How thick the path\'s line is.', value: () => state.pen.width, set: v => { state.pen.width = v }, commit: keep },
    { type: 'toggle', label: 'Fill', help: 'Fills closed shapes with the colour.', value: () => state.pen.fill, set: v => { state.pen.fill = v; keep() } },
    { type: 'toggle', label: 'Symmetry', keys: ['sym-x'], help: 'Each point is mirrored across the centre line as you place it.', value: () => state.symmetry, set: v => { state.symmetry = v; pickingLine = false; refreshCursor(); renderOptions() } },
  ] }
}
const picked = () => selection.length ? selection : directPath ? [topItem(directPath)] : []
function arrange(dir) {
  const items = picked(); if (!items.length) { say('Pick something first (Move tool).'); return }
  for (const it of dir > 0 ? [...items].reverse() : items) {
    const next = dir > 0 ? it.nextSibling : it.previousSibling
    if (next) { if (dir > 0) it.insertAbove(next); else it.insertBelow(next) }
  }
  commit(); refresh(); say(dir > 0 ? 'Brought forward.' : 'Sent back.')
}
function arrangePanel(id) {
  const t = TOOL_LIST.find(x => x.id === id), none = !picked().length
  return { title: t.name, rows: [
    { type: 'info', text: t.hint, keyText: t.key.toUpperCase() },
    { type: 'actions', label: 'With what is picked', help: none ? 'Pick something first: click it, or drag round it.' : undefined, actions: [
      { label: 'Free Transform', help: 'Move, scale and turn it with handles (T). Alt-drag a handle sizes from the centre.', run: () => ftStart(), disabled: none },
      { label: 'The Turn', help: 'Turned, layered copies round a pivot (Shift+T).', run: () => turn.start() },
      { label: 'Bring forward', help: 'One step nearer the front of its layer.', run: () => arrange(1), disabled: none },
      { label: 'Send back', help: 'One step further back in its layer.', run: () => arrange(-1), disabled: none },
      { label: 'Delete', help: 'Remove it (Delete). Undo brings it back.', run: () => removePicked(), disabled: none }] },
    { type: 'actions', label: 'Everything', actions: [{ label: 'Select all', help: 'Pick every line and shape on the sheet (Ctrl/Cmd+A).', run: () => { if (state.tool !== 'move') setTool('move'); selectAll() } }] },
  ] }
}
// Scope shapes: each fits the sheet (or the view), centred, A4 at half A3's area.
const SCOPE_SHAPES = [['a3', 'A3', 1 / Math.SQRT2, 1, 'A3 portrait: the whole sheet\'s height.'], ['a4', 'A4', 1 / Math.SQRT2, Math.SQRT1_2, 'A4 portrait: half of A3.'],
  ['square', 'Square', 1, 1, 'Square: a post or a swatch.'], ['45', '4:5', 0.8, 1, '4:5: an Instagram portrait.'],
  ['916', '9:16', 9 / 16, 1, '9:16: a story, a reel, a phone screen.'], ['169', '16:9', 16 / 9, 1, '16:9: a video or a slide.']]
function setScopeShape(id) {
  const [, label, aspect, scale] = SCOPE_SHAPES.find(s => s[0] === id)
  const R = doc.mode === 'sheet' ? new paper.Rectangle(0, 0, SHEET.w, SHEET.h) : view.bounds
  const c = doc.scope ? new paper.Point(doc.scope.x + doc.scope.w / 2, doc.scope.y + doc.scope.h / 2) : R.center
  const w = Math.min(R.width * 0.94, R.height * 0.94 * aspect) * scale, h = w / aspect
  doc.scope = { ...roundRect(new paper.Rectangle(c.x - w / 2, c.y - h / 2, w, h)), shape: id }
  refreshCanvas(); commit(); renderOptions(); fitView()
  say(`Scope: ${label}, ${doc.scope.w} × ${doc.scope.h} px. Copy and Send take only this.`)
}
function scopePanel() {
  return { title: 'Scope', rows: [
    { type: 'info', text: 'Frame an area: Copy, Copy SVG and Send take only what is inside. Drag on the sheet for any size.', keyText: 'S' },
    { type: 'seg', label: 'Shape', help: 'A frame of that shape, centred on the sheet (or where the scope is).', options: SCOPE_SHAPES.map(([value, label, , , help]) => ({ value, label, help })),
      value: () => doc.scope?.shape, set: setScopeShape },
    { type: 'actions', actions: [{ label: 'Fit view', help: 'Fit the scope (or the sheet) to the window (Ctrl/Cmd+0).', run: fitView },
      { label: 'Clear scope', help: 'Back to the whole sheet (X, or Shift+X from any tool).', disabled: !doc.scope, run: () => { clearScope(); renderOptions() } }] },
  ] }
}
function colourPanel() {
  const colours = [...new Set([...state.recent, ...SWATCHES])].slice(0, 30)
  return { title: 'Colour', rows: [
    { type: 'swatches', label: 'Colour', help: is3d ? 'Click a colour: the selected piece takes it.' : 'Click a colour to draw with it (it recolours what is selected too). D is black, X swaps black and white.',
      options: colours.map(c => ({ value: c, label: c })), value: () => state.color, set: c => setColor(c) },
    { type: 'actions', actions: [
      ...(is3d ? [] : [{ label: 'Eyedropper', help: 'Take a colour from the drawing (I).', run: () => setTool('eyedropper') }]),
      { label: 'Any colour…', help: 'The colour picker, for any colour or a hex code.', run: () => $('colorInput')?.click() }] },
    { type: 'info', text: `Now ${state.color.toUpperCase()}` },
  ] }
}
const SYM_SAY = { centre: 'Centre line: across the upright centre line (the scope\'s, else the sheet\'s); the pairs stay linked.',
  follow: 'Follow: across a line you pick, following its curve: a seam, a branch.', around: 'Around: copies round the centre, pointing every way, as a flower.',
  angled: 'Angled: across a straight line through the centre, at any angle.' }
function symmetryPanel() {
  const S = state.sym, on = () => { saveBrushes(); refreshSymGuide(); refreshCursor(); renderOptions() }
  const rows = [
    { type: 'toggle', label: 'Symmetry', keys: ['sym-x'], help: 'Everything you draw is mirrored as you draw it.', value: () => state.symmetry, set: v => { state.symmetry = v; pickingLine = false; on() } },
    { type: 'seg', label: 'Mirror', keys: ['sym-y'], help: 'How it mirrors.', options: SYM_MODES.map(([value, label]) => ({ value, label, help: SYM_SAY[value] })), value: () => S.mode,
      set: v => { S.mode = v; state.symmetry = true; pickingLine = v === 'follow' && !findByUid(S.line); on(); if (pickingLine) say('Follow: click the line to mirror across. Alt-click switches it later.') } },
  ]
  if (S.mode === 'around') {
    rows.push({ type: 'range', label: 'Copies', min: 2, max: 24, help: 'How many copies go round.', value: () => S.spokes, set: v => { S.spokes = v; refreshSymGuide() }, commit: on })
    rows.push({ type: 'toggle', label: 'Kaleidoscope', help: 'Every other copy mirrored, as a kaleidoscope does.', value: () => S.kaleido, set: v => { S.kaleido = v; on() } })
  }
  if (S.mode === 'angled') rows.push({ type: 'range', label: 'Angle', min: -90, max: 90, unit: '°', help: 'The mirror line\'s angle through the centre.', value: () => S.angle, set: v => { S.angle = v; refreshSymGuide() }, commit: on })
  if (S.mode === 'follow') rows.push({ type: 'actions', actions: [{ label: findByUid(S.line) ? 'Pick another line' : 'Pick line', help: 'Then click the stroke or pen path to mirror across (or Alt-click one any time).', run: () => { pickingLine = true; renderOptions(); say('Click the line to mirror across.') } }] })
  return { title: 'Symmetry', rows }
}
function exportPanel() {
  const fmt = (f, label, help) => ({ label, help, run: () => exportAs(f) })
  if (is3d) return { title: 'Copy and export', rows: [
    { type: 'actions', label: 'Save the model as', help: 'Saved as a file (browsers can\'t copy 3D models).', actions: [
      fmt('glb', 'GLB', 'GLB: for Blender, the web and AR. In metres.'), fmt('obj', 'OBJ', 'OBJ: for CLO3D, Marvelous Designer, ZBrush. In millimetres.'),
      fmt('stl', 'STL', 'STL: for 3D printing. In millimetres.'), fmt('usdz', 'USDZ', 'USDZ: Apple AR, on an iPhone or iPad. In metres.')] },
    { type: 'actions', label: 'This view', actions: [fmt('png', 'Save PNG', 'A picture of this view.'), { label: 'Copy…', help: 'Copy as PNG, SVG or a model (numbered list).', run: () => { studio.copySelection(); openCopy3d() } }] },
    { type: 'actions', label: 'Bring in', actions: [{ label: 'Import OBJ, GLB or STL…', help: 'A model from another app, at its real size.', run: () => studio.importPicker() }] },
  ] }
  return { title: 'Copy and export', rows: [
    { type: 'info', text: `Of ${areaName()}.` },
    { type: 'actions', label: 'Copy', help: 'Onto the clipboard, to paste anywhere.', actions: [{ label: 'Copy PNG', help: 'A picture (Ctrl/Cmd+C).', run: copyPng }, { label: 'Copy SVG', help: 'Editable lines (Ctrl/Cmd+Shift+C).', run: copySvg }] },
    { type: 'actions', label: 'Save as', help: 'A file on your computer.', actions: [
      fmt('png', 'PNG', 'PNG: a picture, sharp, with transparency.'), fmt('svg', 'SVG', 'SVG: lines you can edit in Illustrator, Figma, Affinity.'),
      fmt('pdf', 'PDF', 'PDF: vector, for print and tech packs.'), fmt('jpeg', 'JPEG', 'JPEG: a smaller picture, no transparency.'),
      { label: 'Timelapse', help: 'A video of the sheet drawing itself.', run: () => openTimelapse() }] },
    { type: 'toggle', label: 'Transparent background', help: 'For PNG, SVG and PDF: no white behind the drawing.', value: () => exportTransparent, set: v => { exportTransparent = v } },
  ] }
}
function cleansePanel() {
  const back = is3d ? studio?.hasCleansed() : hasCleansed()
  return { title: 'Cleanse', rows: [
    { type: 'info', text: is3d ? 'Clears the pieces, sweeping them away. Undo, or Bring back, returns them.' : 'Wipes everything drawn, keeping the layers, sweeping it away. Undo, or Bring back, returns it.', keyText: 'Shift C' },
    { type: 'actions', actions: [{ label: 'Cleanse', help: 'Ctrl/Cmd+E or Shift+C too.', run: () => cleanse() },
      { label: 'Bring back', help: 'The last cleansed drawing, as it was.', disabled: !back, run: bringBackCleansed }] },
  ] }
}

// The Brush panel: every brush as a sample stroke it drew itself, colours, the brush's settings,
// pressure and its feel, its effects, Save and Reset. Each with a plain line.
const BRUSH_SAY = {
  round: 'an even line, any size, soft or hard with Opacity.',
  fineliner: 'a fine pen line in real nib sizes, for flats and details.',
  pencil: 'a grainy pencil line; Shade widens it into tone.',
  marker: 'a flat, angled tip, for bold strokes and fills.',
  stitch: 'stitch lines for seams: single, double needle or zigzag.',
  glowpen: 'a fine line with a soft glow round it.',
  neon: 'a bright line with a white core and a wide glow.',
  shadowmarker: 'a marker with a drop shadow, like a cut-out.',
  grainpencil: 'pencil with a printed grain over it.',
  spray: 'a soft, speckled spray.',
  echobrush: 'each stroke repeats behind itself, fading.',
}
// Every panel with keys ends with this: the key map, and putting the keys back.
function keysRow() {
  return { type: 'actions', label: 'Keys', help: 'Click a key cap above, then press a new key, to change it. Hold Alt+Q over the canvas to see them all.',
    actions: [{ label: 'Key map', help: 'Every key for the tool in hand, on a picture of the keyboard.', run: () => extend.showKeyMap(true) },
      { label: 'Reset keys', help: 'Put every key back as it came.', disabled: !extend.keys.changed.length, run: () => { extend.keys.reset(); renderOptions(); say('Keys put back as they came.') } }] }
}
function brushPanel() {
  const name = state.brush.preset, ps = state.presets[name], base = baseOf(name), def = PRESETS[name]
  const keep = () => { saveBrushes(); renderOptions(); refreshRing() }
  const brushIds = [...Object.keys(PRESETS).filter(id => !PRESETS[id].mine && !PRESETS[id].effectBrush), ...Object.keys(PRESETS).filter(id => PRESETS[id].effectBrush), ...Object.keys(PRESETS).filter(id => PRESETS[id].mine)]
  const rows = [{ type: 'cards', label: 'Brush', help: 'Each drawn by the brush itself, in your colour. Q (or right-click and hold) is the quick wheel.',
    options: brushIds.map(id => { const url = wheelPreview(id); return { value: id, label: PRESETS[id].name, img: url ? `<img src="${url}" alt="">` : '',
      help: `${PRESETS[id].name}: ${BRUSH_SAY[id] || 'your own brush, with its settings and effects.'}` } }),
    value: () => state.brush.preset,
    set: id => { state.brush.preset = id; if (state.tool !== 'brush' && state.tool !== 'hover') setTool('brush'); fxPanel?.render(); keep(); say(`${PRESETS[id].name}.`) } }]
  const colours = [...new Set([...state.recent, ...SWATCHES])].slice(0, 30)
  rows.push({ type: 'swatches', label: 'Colour', help: 'Click a colour to draw with it (it recolours what is selected too). D is black, X swaps black and white.',
    options: colours.map(c => ({ value: c, label: c })), value: () => state.color, set: c => setColor(c) })
  rows.push({ type: 'actions', actions: [
    { label: 'Eyedropper', help: 'Take a colour from the drawing (I).', run: () => setTool('eyedropper') },
    { label: 'Any colour…', help: 'The colour picker, for any colour or a hex code.', run: () => $('colorInput')?.click() }] })
  const range = (label, key, min, max, unit, help, keys, step = 1) => rows.push({ type: 'range', label, min, max, step, unit, help, keys,
    value: () => ps[key], set: v => { ps[key] = v; refreshRing() }, commit: keep })
  if (base === 'fineliner') {
    rows.push({ type: 'seg', label: 'Nib', help: 'The pen\'s size, as on a real fineliner.', keys: ['size-down', 'size-up'],
      options: NIBS.map(([mm]) => ({ value: mm, label: String(mm) })), value: () => ps.nib, set: v => { ps.nib = Number(v); keep() } })
  } else if (base === 'stitch') {
    rows.push({ type: 'seg', label: 'Type', help: 'Single, double needle (two rows) or zigzag.', options: [['single', 'Single'], ['double', 'Double'], ['zigzag', 'Zigzag']].map(([value, label]) => ({ value, label })),
      value: () => ps.type, set: v => { ps.type = v; keep() } })
    range('Stitch', 'stitch', 2, 16, ' px', 'How long each stitch is.')
    range('Gap', 'gap', 1, 10, ' px', 'The space between stitches.')
    range('Needle gap', 'needle', 2, 20, ' px', 'How far apart the two rows are (double), or how wide the zigzag.')
    range('Weight', 'weight', 0.5, 4, ' px', 'How thick the thread is.', ['size-down', 'size-up'], 0.1)
  } else {
    const [lo, hi] = SIZE_LIMITS[base] || [1, 300]
    range('Size', 'size', lo, hi, ' px', 'How wide the line is. [ and ] too, or Alt + right-drag on the canvas.', ['size-down', 'size-up'])
    if (base === 'marker') range('Angle', 'angle', 0, 180, '°', 'Which way the chisel tip points.')
    if (base === 'pencil') range('Shade', 'shade', 0, 100, ' %', 'Widens the line into soft tone, as the side of a pencil.')
    if ('opacity' in ps) range('Opacity', 'opacity', base === 'marker' ? 10 : 5, 100, ' %', 'How see-through the ink is. Shift + 1…0 sets 10…100 %.', ['opacity'])
  }
  if ('smoothing' in ps) range('Smoothing', 'smoothing', 0, 100, ' %', 'Evens out the wobble of your hand. 0 keeps every wiggle.', ['smooth-down', 'smooth-up'])
  const pr = state.tool === 'hover' ? state.touchpad : state.brush
  if (['round', 'marker'].includes(base)) {
    rows.push({ type: 'toggle', label: 'Pressure', keys: ['pressure'], help: 'Width follows how hard the pen presses. A mouse or touchpad draws at the Size.', value: () => pr.pressure, set: v => { pr.pressure = v; keep() } })
  }
  if (['round', 'marker', 'pencil'].includes(base)) {
    rows.push({ type: 'seg', label: 'Pressure feel', help: 'Soft: a full line from a light touch. Firm: press harder for width.',
      options: [['soft', 'Soft'], ['normal', 'Normal'], ['firm', 'Firm']].map(([value, label]) => ({ value, label })), value: () => ps.feel || 'normal', set: v => { ps.feel = v; keep() } })
    range('Thinnest', 'thin', 5, 100, ' %', 'How thin the line is at the lightest touch.')
    rows.at(-1).value = () => ps.thin ?? 5
  }
  const on = fx.activeFx(ps.fx)
  rows.push({ type: 'actions', label: 'Effects', help: on.length ? `This brush draws with ${[...new Set(on.map(e => fx.EFFECTS[e.type].label))].join(', ')}. Shift + [ and ] change the first one.` : 'Glow, shadow, outline, echo or grain on every stroke.',
    actions: [{ label: on.length ? 'Change effects…' : 'Add effects…', help: 'Opens the Effects panel for this brush.', run: () => openFx('brush') }] })
  rows.push(keysRow())
  rows.push({ type: 'actions', label: 'This brush', actions: [
    { label: 'Save brush…', help: 'Keep these settings and effects under a name of your own (in the options bar).', run: () => { savingBrush = true; renderOptions(); setTimeout(() => $('opt-brush-name')?.focus(), 0) } },
    { label: '↺ Reset', help: `Put ${def.name} back to how ${def.mine ? 'you saved it' : 'it ships'}.`, run: () => { resetBrush(name); fxPanel?.render(); keep(); say(`${def.name} reset.`) } }] })
  return { title: `Brush · ${def.name}`, wide: true, rows }
}
// The key map's jobs for the tool in hand, and the keys drampt already uses (a key changed in a
// panel can't take one of those).
const LH_SHORT = { 'size-down': 'Smaller', 'size-up': 'Bigger', 'smooth-down': 'Smoothing −', 'smooth-up': 'Smoothing +', pressure: 'Pressure on/off', 'draw-kind': 'Ink ⇄ Forms' }
function keyJobs() {
  const k = extend.keys, jobs = {}, mine = []
  let title, more
  if (is3d) {
    const j = studio.keyJobs(); Object.assign(jobs, j.jobs); title = j.title
    const short = { ...LH_SHORT, ...(j.short || {}) }
    for (const a of Object.keys(j.lh === false ? {} : short)) { if (a === 'draw-kind' && j.blender) continue; const c = k.binding(a); if (!c.includes('+')) { jobs[c] = short[a]; if (k.changed.includes(a)) mine.push(c) } }
    more = [[`${k.label('sym-x')} ${k.label('sym-z')}`, 'Symmetry X Z (Draw, Sculpt, Relief; a piece\'s mirror)'], ['Alt Q', 'Panels (hold: this map)'], ['Shift C', 'Cleanse'], ['Space', 'Pan (hold)'], ['F', 'Frame'], ['Tab', 'Edit shape']]
  } else {
    const t = TOOL_LIST.find(x => x.id === state.tool)
    title = `2D · ${t.name}`
    for (const x of TOOL_LIST) jobs[`Key${x.key.toUpperCase()}`] = x.name
    Object.assign(jobs, { KeyQ: 'Brush wheel (hold)', KeyT: 'Free Transform', KeyX: 'Black ⇄ white', KeyD: 'Black', KeyZ: 'Zoom (hold Z)', KeyE: 'Eraser' })
    for (const a of Object.keys(LH_SHORT)) { if (a === 'draw-kind') continue; const c = k.binding(a); if (!c.includes('+')) { jobs[c] = LH_SHORT[a]; if (k.changed.includes(a)) mine.push(c) } }
    more = [['⇧1…0', 'Opacity 10…100 %'], [k.label('sym-x'), 'Symmetry on/off'], [k.label('sym-y'), 'Next symmetry'], ['Alt Q', 'Panels (hold: this map)'],
      ['[ ]', 'Size'], ['Shift T', 'The Turn'], ['Shift C', 'Cleanse'], ['Space', 'Pan (hold)'], ['Alt + right-drag', 'Arrows: → width, ↑ Smoothing, ↗ opacity']]
  }
  return { title, jobs, more, mine }
}
const KEYS_TAKEN = {
  KeyQ: 'the brush wheel (Q)', KeyW: '3D Move (W)', KeyE: 'the Eraser (3D: Rotate)', KeyR: '3D Scale (R)', KeyT: 'Free Transform (T)', KeyA: 'Direct Selection (A)',
  KeyS: 'the Scope (S)', KeyD: 'black (3D: Draw)', KeyF: '3D Frame (F)', KeyZ: 'Zoom (Z)', KeyX: 'black and white (X)', KeyV: 'Move (3D: Select)', KeyB: 'the Brush (B)',
  KeyN: 'Touchpad mode (N)', KeyI: 'the Eyedropper (I)', KeyH: 'the Hand (3D: Hide)', KeyP: 'the Pen (P)', KeyO: '3D Orbit (O)', Backquote: '3D Walk (`)',
  Space: 'Pan (Space)', Tab: 'Edit mode and Focus (Tab)', Enter: 'Finish (Enter)', Escape: 'Esc', Delete: 'Delete', Backspace: 'Delete', BracketLeft: 'size ([)', BracketRight: 'size (])',
  Digit0: '3D: look through the camera (0)', ArrowLeft: 'nudge', ArrowRight: 'nudge', ArrowUp: 'nudge', ArrowDown: 'nudge',
  'Shift+KeyA': '3D Add (Shift+A)', 'Shift+KeyT': 'The Turn (Shift+T)', 'Shift+KeyC': 'Cleanse (Shift+C)', 'Shift+KeyX': 'clear the scope (Shift+X)', 'Shift+Tab': '3D Focus (Shift+Tab)',
  'Shift+BracketLeft': 'an effect\'s amount', 'Shift+BracketRight': 'an effect\'s amount', 'Alt+KeyQ': 'the panels (Alt+Q)', 'Alt+KeyH': '3D: show everything (Alt+H)',
  'Alt+KeyF': 'a browser menu (Alt+F)', 'Alt+KeyE': 'a browser menu (Alt+E)', 'Alt+KeyD': 'the address bar (Alt+D)',
}
extend = createExtend({ resolve: panelTarget, build: panelSpec, say, safeTop: () => (layout?.lite ? 8 : $('stageWrap').getBoundingClientRect().top),
  keyJobs, keyTaken: combo => KEYS_TAKEN[combo] || (/^(Shift\+)?F\d+$/.test(combo) ? 'a browser key' : null) })

// ---- start ------------------------------------------------------------------------------------------
function start() {
  let restored = false
  try {
    const saved = localStorage.getItem(STORE_KEY)
    if (saved) { restore(saved); restored = contentLayers().length > 0 }
  } catch (_) { /* nothing saved, or storage blocked */ }
  if (!restored) addLayer('Layer 1', boardLayer)
  current = snapshot()
  renderTools(); renderOptions(); renderColor(); refresh(); refreshCursor()
  view.viewSize = new paper.Size(stage.clientWidth, stage.clientHeight)
  refreshCanvas()
  fitView()
  say(restored && hasContent() ? 'Your last sheet is back. New starts a fresh one.' :
    'Draw, or paste / drop a render, photo or SVG (Ctrl/Cmd+V).')
  let last = '2d'
  try { last = localStorage.getItem('drampt.mode') || '2d' } catch (_) { /* fine */ }
  if (last === '3d') set3D(true)
  extend.restore()
}

let stampCount = 0

// For the test page and for automated checks.
window.drampt = { extend: () => extend, exportAs, sheetToPdf: () => toPdf(), toSvg, fx, turn: () => turn, toPngBlob, hasContent, setTool, state, doc, project, say, commit, undo, redo, exportArea,
  layer: () => activeLayer, set3D, is3d: () => is3d, select: items => select(items),
  spineInfo: () => spineEdit && { points: spineEdit.proxy.segments.length, anchors: spineEdit.proxy.segments.map(sg => [sg.point.x, sg.point.y]) },
  pointsOfSelected: () => directPath ? pathPoints(topItem(directPath)) : 0,
  allItems: () => leafLayers().reduce((n, l) => n + l.children.length, 0),
  visibleItems: () => leafLayers().filter(shown).reduce((n, l) => n + l.children.length, 0),
  selectionCount: () => selection.length }

start()
