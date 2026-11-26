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

import { PRESETS, NIBS, FILLED_KINDS, presetSize, buildStroke, outlinePath, offsetPath, stitchAlong, speedPressure } from './brushes.js'
import { sheetToPdf } from './pdf.js'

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

const state = {
  tool: 'brush',
  color: '#000000',
  recent: [],
  brush: { preset: 'round', pressure: true },
  hover: { preset: 'fineliner' },
  presets: JSON.parse(JSON.stringify(PRESETS)),   // each preset keeps its own settings
  eraser: { size: 30, mode: 'area', pressure: true },
  stitchPath: { distance: 6, side: 1 },
  pen: { width: 2, fill: false },
  symmetry: false,
}

// Canvas settings that undo and autosave cover: Sheet or Infinite, and the
// scope, an area { x, y, w, h } that Copy, Copy SVG and Send are limited to.
const doc = { mode: 'sheet', scope: null }

// Symmetry mirrors across the scope's centre line, else the sheet's.
const scopeRect = () => new paper.Rectangle(doc.scope.x, doc.scope.y, doc.scope.w, doc.scope.h)
const currentAxis = () => doc.scope ? doc.scope.x + doc.scope.w / 2 : SHEET.w / 2

paper.setup($('stage'))
paper.settings.handleSize = 7
paper.settings.hitTolerance = 4
const project = paper.project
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

const contentLayers = () => project.layers.filter(l => l.data.content)
let activeLayer = null

function addLayer(name, above = activeLayer) {
  const layer = new paper.Layer({ name, insert: false })
  layer.data = { content: true, uid: nextUid() }
  layer.insertAbove(above || contentLayers().at(-1) || boardLayer)
  overlay.bringToFront()
  activeLayer = layer
  return layer
}

function layerNameSuggestion(prefix) {
  const taken = new Set(contentLayers().map(l => l.name))
  let n = 1
  while (taken.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

function editableLayer() {
  if (!activeLayer || !activeLayer.data.content) return null
  if (activeLayer.locked) { say('This layer is locked. Unlock it in the Layers panel.'); return null }
  if (!activeLayer.visible) { say('This layer is hidden. Show it in the Layers panel.'); return null }
  return activeLayer
}

const hasContent = () => contentLayers().some(l => l.visible && l.children.length > 0)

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
  twin.data = { ...item.data, uid: nextUid(), twin: item.data.uid }
  item.data.twin = twin.data.uid
  twin.insertAbove(item)
  return twin
}

// Rebuilds an item's linked twin from it after an edit.
function syncTwin(item) {
  const twin = findByUid(item.data.twin)
  if (!twin) { delete item.data.twin; return }
  const fresh = mirrored(item, axisOf(item))
  fresh.data = { ...twin.data }
  fresh.selected = false
  twin.replaceWith(fresh)
}

function unlinkTwin(item) {
  const twin = findByUid(item.data.twin)
  if (twin) delete twin.data.twin
  delete item.data.twin
}

// ---- history (and autosave) ----------------------------------------------------
let current = null
const undoStack = []
const redoStack = []

function snapshot() {
  const layers = contentLayers()
  return JSON.stringify({ layers: layers.map(l => l.exportJSON({ asString: false })),
    active: layers.indexOf(activeLayer), mode: doc.mode, scope: doc.scope })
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
  if (layers.length === 0) layers = [addLayer('Layer 1', boardLayer)]
  activeLayer = layers[Math.max(0, Math.min(data.active, layers.length - 1))] || layers[0]
  overlay.bringToFront()
  doc.mode = data.mode === 'infinite' ? 'infinite' : 'sheet'
  doc.scope = data.scope || null
  refreshCanvas()
}

function commit() {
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
function autosave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, current) } catch (_) { /* full or blocked: fine */ }
  }, 400)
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

function fitView() {
  const box = view.viewSize, r = focusRect()
  view.zoom = Math.min(32, Math.max(0.05, Math.min((box.width - 48) / r.width, (box.height - 48) / r.height)))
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
  for (const layer of contentLayers()) {
    if (!layer.visible) continue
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
      return layer && layer.data.content && layer.visible && !layer.locked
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
  return { size: state.eraser.size, thinning: state.eraser.pressure ? 0.6 : 0, smoothing: 0.5, streamline: 0.3,
    simulatePressure: false, last }
}

// One stroke being drawn with a brush preset, by the Brush or Hover Draw tool.
function strokeSession(layer, presetName, isPen) {
  const pts = [], settings = state.presets[presetName]
  const seed = Math.round(Math.random() * 1000)
  let live = null, liveTwin = null
  function render(last) {
    live?.remove(); liveTwin?.remove(); live = liveTwin = null
    const item = buildStroke(presetName, pts, settings,
      { color: state.color, isPen, last, pressureOn: state.brush.pressure, seed })
    if (!item) return
    item.data = { kind: PRESETS[presetName].kind, uid: nextUid(), axis: currentAxis(), seed }
    layer.addChild(item)
    live = item
    if (state.symmetry) liveTwin = addTwin(item)
  }
  return {
    get count() { return pts.length },
    add(samples) { for (const p of samples) pts.push(p); render(false) },
    finish() { render(true); return live !== null },
  }
}

// ---- tools -------------------------------------------------------------------------
// Each tool: { down(e), move(e), drag(e), up(e), cursor, key? }. `e.point` is in
// sheet coordinates, `e.pressure`, `e.isPen`, `e.alt`, `e.shift`, `e.viewPoint`;
// `e.samples` are the points since the last event, each with pressure, altitude, azimuth.

const tools = {}

tools.brush = (() => {
  let session = null
  return {
    cursor: 'none',
    down(e) {
      const layer = editableLayer(); if (!layer) return
      session = strokeSession(layer, state.brush.preset, e.isPen)
      session.add(e.samples)
    },
    drag(e) { session?.add(e.samples) },
    up() {
      if (!session) return
      session.finish(); session = null
      commit()
    },
  }
})()

// Hover Draw: ink follows the pointer with no button held (touchpad, mouse).
// Click to start or stop; hold D to lift the pen, release D to put it down.
tools.hover = (() => {
  let inking = false, lifted = false, session = null
  function end() {
    if (!session) return
    if (session.finish()) commit()
    session = null
  }
  function show() { renderOptions(); refreshRing() }
  function move(e) {
    if (!inking || lifted) return
    if (!session) {
      const layer = editableLayer()
      if (!layer) { inking = false; show(); return }
      session = strokeSession(layer, state.hover.preset, e.isPen)
    }
    // A stylus hovering above the screen reads almost no pressure: draw at half.
    session.add(e.samples.map(p => { if (p.pressure < 0.06) p.pressure = 0.5; return p }))
    if (session.count > 5000) end()   // keep one endless stroke from slowing things down
  }
  return {
    cursor: 'none',
    get inking() { return inking && !lifted },
    get status() { return !inking ? 'idle' : lifted ? 'lifted' : 'inking' },
    down() {
      if (inking) { end(); inking = false; lifted = false; say('Stopped. Click to draw again.') }
      else if (editableLayer()) { inking = true; lifted = false; say('Inking: move to draw. Hold D to lift the pen.') }
      show()
    },
    move, drag: move,
    lift() { if (!inking || lifted) return; end(); lifted = true; show() },
    drop() { if (!lifted) return; lifted = false; show() },
    stop() { end(); inking = false; lifted = false; show() },
    leave() {
      if (!inking) return
      end(); inking = false; lifted = false; show()
      say('Paused: the pointer left the canvas. Click to draw again.')
    },
  }
})()

tools.eraser = (() => {
  let points = null, preview = null, layer = null, isPen = false, target = null
  function shapeFor(last) {
    const pts = state.eraser.pressure && !isPen ? speedPressure(points) : points
    return outlinePath(pts, eraserOptions(last))
  }
  function showPreview() {
    preview?.remove(); preview = null
    const s = shapeFor(false); if (!s) return
    const group = new paper.Group({ insert: false })
    group.addChild(s)
    if (state.symmetry) group.addChild(mirrored(s, currentAxis()))
    group.fillColor = new paper.Color(1, 0.3, 0.3, 0.35)
    overlay.addChild(group)
    preview = group
  }
  const touches = (item, shape) => item instanceof paper.Raster ||
    (item.intersects ? item.intersects(shape) : true) || shape.contains(item.bounds.center)
  let skippedPicture = false
  function eraseWith(shape, container = layer) {
    for (const item of [...container.children]) {
      if (!item.bounds.intersects(shape.bounds)) continue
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
    unlinkTwin(topItem(item))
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
    down(e) {
      layer = editableLayer(); if (!layer) return
      isPen = e.isPen
      target = null
      if (state.eraser.mode === 'path') {
        target = pathTarget(e.point)
        if (!target) { say('Start on a line to erase part of it.'); layer = null; return }
      }
      points = e.samples.slice(); showPreview()
    },
    drag(e) { if (!points) return; points.push(...e.samples); showPreview() },
    up() {
      if (!points) return
      preview?.remove(); preview = null
      const shape = shapeFor(true)
      skippedPicture = false
      if (shape && target) {
        const twin = findByUid(topItem(target).data?.twin)
        eraseOne(target, shape)
        if (state.symmetry && twin) {
          const twinPath = twin instanceof paper.PathItem ? twin : null
          if (twinPath) eraseOne(twinPath, mirrored(shape, currentAxis()))
        }
      } else if (shape) {
        eraseWith(shape)
        if (state.symmetry) eraseWith(mirrored(shape, currentAxis()))
      }
      points = null; target = null
      commit()
      if (skippedPicture) say('Area erasing skips pictures. Switch the eraser to Object to remove one.')
    },
  }
})()

tools.pen = (() => {
  let path = null, twin = null, dragging = null, closing = false, layer = null
  const nearFirst = p => path && path.segments.length > 1 &&
    path.firstSegment.point.getDistance(p) < 8 / view.zoom
  function updateTwin() {
    twin?.remove(); twin = null
    if (path && state.symmetry) {
      twin = mirrored(path, currentAxis()); twin.selected = false; overlay.addChild(twin)
    }
  }
  function updateRubber(p) {
    rubber.removeSegments()
    if (!path || !p) return
    const last = path.lastSegment
    rubber.add(new paper.Segment(last.point, null, last.handleOut), new paper.Segment(p))
  }
  function finish() {
    rubber.removeSegments()
    twin?.remove(); twin = null
    if (!path) return
    const done = path; path = null; dragging = null; closing = false
    done.selected = false
    if (done.segments.length < 2) { done.remove(); refresh(); return }
    done.data = { kind: 'pen', uid: nextUid(), axis: currentAxis() }
    if (state.symmetry) addTwin(done)
    commit()
  }
  return {
    cursor: 'crosshair',
    finish,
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

tools.direct = (() => {
  let target = null, kind = null, segment = null, last = null, moved = false
  return {
    cursor: 'default',
    down(e) {
      const hit = hitItem(e.point, { segments: true, handles: true })
      if (directPath) directPath.selected = false
      target = null; segment = null; kind = null; moved = false
      if (!hit || !(hit.item instanceof paper.Path)) { directPath = null; renderOptions(); return }
      target = hit.item; directPath = target; last = e.point
      renderOptions()
      if (hit.type === 'segment') { kind = 'point'; segment = hit.segment; target.selected = false; segment.selected = true }
      else if (hit.type === 'handle-in' || hit.type === 'handle-out') {
        kind = hit.type; segment = hit.segment; target.selected = false; segment.selected = true
      } else { kind = 'path'; target.selected = true }
    },
    drag(e) {
      if (!target) return
      const delta = e.point.subtract(last); last = e.point; moved = true
      if (kind === 'point') segment.point = segment.point.add(delta)
      else if (kind === 'path') target.position = target.position.add(delta)
      else {
        const own = kind === 'handle-in' ? 'handleIn' : 'handleOut'
        const other = kind === 'handle-in' ? 'handleOut' : 'handleIn'
        segment[own] = segment[own].add(delta)
        if (!e.alt && !segment[other].isZero()) {
          segment[other] = segment[own].normalize(-segment[other].length)
        }
      }
      const owner = topItem(target)
      if (owner.data.twin) syncTwin(owner)
    },
    up() { if (target && moved) commit(); target = null },
    // Topstitch beside the selected path, `distance` away on one side.
    stitchAlongPath() {
      if (!directPath) return
      const s = state.presets.stitch, sp = state.stitchPath
      const base = sp.distance > 0 ? offsetPath(directPath, sp.side * sp.distance) : directPath.clone({ insert: false })
      const item = stitchAlong(base, s, state.color)
      if (!item) return
      item.data = { kind: 'stitch', uid: nextUid(), axis: currentAxis() }
      item.insertAbove(topItem(directPath))
      if (state.symmetry) addTwin(item)
      commit()
      say('Topstitch added along the path. Change stitch settings under Brush → Topstitch.')
    },
    remove() {
      if (!directPath) return false
      const owner = topItem(directPath)
      unlinkTwin(owner); owner.remove(); directPath = null; commit(); return true
    },
  }
})()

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
      if (e.shift) select(selection.includes(item) ? selection.filter(i => i !== item) : [...selection, item])
      else if (!selection.includes(item)) select([item])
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

tools.zoom = {
  cursor: 'zoom-in',
  down(e) { zoomAt(e.alt ? 0.5 : 2, e.viewPoint) },
}

const TOOL_LIST = [
  { id: 'move', key: 'v', name: 'Move', hint: 'Click to select, Shift-click to add, drag to move. Arrows nudge, Delete removes. Ctrl/Cmd+T: Free Transform.' },
  { id: 'direct', key: 'a', name: 'Direct Selection', hint: 'Drag points or curve handles. Alt-drag a handle to make a corner. Delete removes the path.' },
  { id: 'pen', key: 'p', name: 'Pen', hint: 'Click for corners, drag for curves (Alt for a one-sided handle). Click the first point to close; Enter or Esc to finish.' },
  { id: 'brush', key: 'b', name: 'Brush', hint: '[ and ] change the size. Pressure and tilt work with a stylus; with a mouse, speed stands in for pressure.' },
  { id: 'hover', key: 'n', name: 'Hover Draw', hint: 'Click to start inking, then just move: no button held. Hold D to lift the pen, release to keep drawing. Esc or click stops.' },
  { id: 'eraser', key: 'e', name: 'Eraser', hint: 'Area cuts strokes and shapes (size follows pressure); Path erases only the line you start on; Object removes whatever you touch.' },
  { id: 'eyedropper', key: 'i', name: 'Eyedropper', hint: 'Click a line, shape or picture to take its colour.' },
  { id: 'hand', key: 'h', name: 'Hand', hint: 'Drag to pan. Hold Space with any tool to pan.' },
  { id: 'scope', key: 's', name: 'Scope', hint: 'Drag to frame an area: the view focuses on it, and Copy, Copy SVG and Send take only what is inside. Drag inside the frame to move it.' },
  { id: 'zoom', key: 'z', name: 'Zoom', hint: 'Click to zoom in, Alt-click to zoom out. Ctrl/Cmd + scroll or pinch also zooms.' },
]

function setTool(id) {
  if (ft.active) ftCommit()
  if (state.tool === 'pen' && id !== 'pen') finishPen()
  if (state.tool === 'hover' && id !== 'hover') tools.hover.stop()
  if (id !== 'move' && id !== 'direct') clearSelection()
  state.tool = id
  rubber.removeSegments()
  refreshCursor()
  renderTools(); renderOptions()
}

// ---- pointer input -----------------------------------------------------------------
const stage = $('stage')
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

// While Free Transform is on, the pointer works its box whatever the tool.
const activeTool = () => ft.active ? ftTool : tools[state.tool]

stage.addEventListener('pointerdown', ev => {
  if (ev.button === 1 || spacePan) {               // middle button or Space: pan
    panFrom = new paper.Point(ev.offsetX, ev.offsetY); capture(ev); return
  }
  if (ev.button !== 0) return
  capture(ev)
  pointerDown = true
  activeTool().down?.(toEvent(ev))
})

stage.addEventListener('pointermove', ev => {
  const e = toEvent(ev, ev.getCoalescedEvents ? ev.getCoalescedEvents() : null)
  $('cursorLabel').textContent = `X ${Math.round(e.point.x)}  Y ${Math.round(e.point.y)}`
  if (panFrom) {
    view.center = view.center.subtract(e.viewPoint.subtract(panFrom).divide(view.zoom)); panFrom = e.viewPoint; return
  }
  placeRing(e.point)
  if (pointerDown) activeTool().drag?.(e)
  else activeTool().move?.(e)
})

function endPointer(ev) {
  if (panFrom) { panFrom = null; return }
  if (!pointerDown) return
  pointerDown = false
  activeTool().up?.(toEvent(ev))
}
stage.addEventListener('pointerup', endPointer)
stage.addEventListener('pointercancel', endPointer)
stage.addEventListener('pointerleave', () => {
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
  if (state.tool === 'eraser') return state.eraser.size
  const name = state.tool === 'hover' ? state.hover.preset : state.brush.preset
  return presetSize(name, state.presets[name])
}

function placeRing(point) {
  const show = ['brush', 'hover', 'eraser'].includes(state.tool) && !spacePan && !ft.active
  cursorRing.visible = cursorRing2.visible = show
  if (!show) return
  const r = Math.max(ringSize() / 2, 3 / view.zoom)
  for (const ring of [cursorRing, cursorRing2]) {
    ring.scale(r / (ring.bounds.width / 2 || 1))
    ring.position = point
  }
}

// Hover Draw fills the ring while ink flows.
function refreshRing() {
  cursorRing.fillColor = state.tool === 'hover' && tools.hover.inking ? new paper.Color(0.23, 0.55, 0.96, 0.35) : null
}

function refreshCursor() {
  stage.style.cursor = spacePan ? 'grab' : ft.active ? 'default' : tools[state.tool].cursor
  axisLine.visible = state.symmetry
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
  if (is3d) {
    if (mod && key === 'c') { ev.preventDefault(); ev.shiftKey ? copySvg() : copyPng(); return }
    studio.keydown(ev)
    return
  }

  if (key === ' ' && !spacePan) { spacePan = true; refreshCursor(); ev.preventDefault(); return }
  if (mod && key === 't') { ev.preventDefault(); ft.active ? ftCommit() : ftStart(); return }
  if (ft.active && ev.key === 'Enter') { ev.preventDefault(); ftCommit(); return }
  if (ft.active && ev.key === 'Escape') { ev.preventDefault(); ftCancel(); return }
  if (mod && key === 'z') { ev.preventDefault(); if (ft.active) ftCancel(); ev.shiftKey ? redo() : undo(); return }
  if (mod && key === 'y') { ev.preventDefault(); redo(); return }
  if (mod && (key === '=' || key === '+')) { ev.preventDefault(); zoomAt(1.25); return }
  if (mod && key === '-') { ev.preventDefault(); zoomAt(0.8); return }
  if (mod && key === '0') { ev.preventDefault(); fitView(); return }
  if (mod && key === '1') { ev.preventDefault(); actualSize(); return }
  if (mod && key === 'c') { ev.preventDefault(); ev.shiftKey ? copySvg() : copyPng(); return }
  if (mod) return

  if (state.tool === 'hover' && key === 'd') {      // Hover Draw: hold D to lift the pen
    ev.preventDefault()
    if (!ev.repeat) tools.hover.lift()
    return
  }
  if (ev.key === 'Enter' || ev.key === 'Escape') {
    if (state.tool === 'pen') finishPen()
    else if (state.tool === 'hover') tools.hover.stop()
    else { clearSelection(); refresh() }
    return
  }
  if (ev.key === 'Delete' || ev.key === 'Backspace') {
    ev.preventDefault()
    if (!tools.move.remove()) tools.direct.remove()
    return
  }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
  if (arrows[key]) {
    const [dx, dy] = arrows[key], step = ev.shiftKey ? 10 : 1
    if (tools.move.nudge(dx * step, dy * step)) ev.preventDefault()
    return
  }
  if (key === '[' || key === ']') { resize(key === ']' ? 1 : -1); renderOptions(); return }
  if (key === 'x') { setColor(state.color.toLowerCase() === '#ffffff' ? '#000000' : '#ffffff'); return }
  if (key === 'd') { setColor('#000000'); return }
  const tool = TOOL_LIST.find(t => t.key === key)
  if (tool) setTool(tool.id)
})

document.addEventListener('keyup', ev => {
  if (is3d) { studio.keyup(ev); return }
  if (ev.key === ' ') { spacePan = false; panFrom = null; refreshCursor() }
  if (ev.key.toLowerCase() === 'd' && state.tool === 'hover') tools.hover.drop()
})

// [ and ]: the current tool's size, or the fineliner's next nib.
function resize(dir) {
  if (state.tool === 'eraser') {
    const e = state.eraser, step = e.size < 10 ? 1 : e.size < 50 ? 5 : 10
    e.size = Math.max(1, Math.min(300, e.size + dir * step)); return
  }
  const name = state.tool === 'hover' ? state.hover.preset : state.brush.preset
  const s = state.presets[name]
  if (name === 'fineliner') {
    const i = NIBS.findIndex(([n]) => n === s.nib)
    s.nib = NIBS[Math.max(0, Math.min(NIBS.length - 1, i + dir))][0]
  } else if (name === 'stitch') {
    s.weight = Math.max(0.5, Math.min(4, Math.round((s.weight + dir * 0.2) * 10) / 10))
  } else {
    const step = s.size < 10 ? 1 : s.size < 50 ? 5 : 10
    s.size = Math.max(1, Math.min(300, s.size + dir * step))
  }
}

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
  if (is3d) { if (item && !typing()) { ev.preventDefault(); studio.pasteImage(item.getAsFile()) } return }
  if (item) { ev.preventDefault(); place(() => placeFile(item.getAsFile())); return }
  if (typing()) return
  if (SVG_TEXT.test(text)) { ev.preventDefault(); place(() => placeSvg(text)) }
})

const wrap = $('stageWrap')
wrap.addEventListener('dragover', ev => { ev.preventDefault(); wrap.classList.add('dropping') })
wrap.addEventListener('dragleave', () => wrap.classList.remove('dropping'))
wrap.addEventListener('drop', ev => {
  ev.preventDefault(); wrap.classList.remove('dropping')
  const file = [...ev.dataTransfer.files].find(f => f.type.startsWith('image/') || /\.svg$/i.test(f.name))
  if (file) place(() => placeFile(file)); else say('Drop an image or an SVG file.')
})

// ---- export: SVG and PNG ----------------------------------------------------------------
function toSvg({ transparent = false } = {}) {
  const area = exportArea(), box = new paper.Rectangle(area.x, area.y, area.w, area.h)
  const parts = []
  for (const layer of contentLayers()) {
    if (!layer.visible) continue
    // Only what reaches into the area travels; the viewBox crops the rest.
    const copy = layer.clone({ insert: false, deep: false })
    for (const item of layer.children) if (item.bounds.intersects(box)) copy.addChild(item.clone({ insert: false }))
    if (copy.children.length) parts.push(copy.exportSVG({ asString: true, precision: 2 }))
  }
  // Drop Paper.js bookkeeping so the file opens cleanly in Illustrator and Figma.
  const body = parts.join('')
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
  say('Free Transform: drag inside to move, a handle to scale (Shift: free, Alt: from centre), outside to rotate (Shift: 15°). Enter applies, Esc cancels.')
}

function ftApply() {
  const m = ftMatrix(), inSet = new Set(ft.items.map(it => it.data?.uid))
  ft.items = ft.items.map((it, i) => {
    const fresh = ft.originals[i].clone({ insert: false })
    fresh.transform(m)
    it.replaceWith(fresh)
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
        const pivot = e.alt ? b.center : new paper.Point(b.x + (1 - u) * b.width, b.y + (1 - v) * b.height)
        let sx = u === 0.5 ? 1 : (local.x - pivot.x) / (handle.x - pivot.x || 1)
        let sy = v === 0.5 ? 1 : (local.y - pivot.y) / (handle.y - pivot.y || 1)
        if (u !== 0.5 && v !== 0.5 && !e.shift) {   // corners keep proportions unless Shift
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
  eyedropper: '<path d="M14.5 5.5l4 4M16.5 3.5a2.1 2.1 0 013 3l-2 2-3-3z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/><path d="M13.5 6.5l-8 8-1 4 4-1 8-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v7c0 4-2.5 7-6.5 7S5 17.5 4 15l-1-3a1.5 1.5 0 012.6-1.4L8 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  scope: '<path d="M7 3v4H3M17 3v4h4M7 21v-4H3M17 21v-4h4" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="9" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 1.5"/>',
  zoom: '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.5 14.5L20 20M7.5 10h5M10 7.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eye: '<path d="M1.5 8S4 3 8 3s6.5 5 6.5 5S12 13 8 13 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor"/><path d="M5 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  plus: '<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  up: '<path d="M8 3l-4.5 5h3V13h3V8h3z" fill="currentColor"/>',
  down: '<path d="M8 13l-4.5-5h3V3h3v5h3z" fill="currentColor"/>',
}
const icon = (name, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${ICONS[name]}</svg>`

function renderTools() {
  if (is3d) return studio.renderTools()
  const strip = $('tools')
  strip.innerHTML = ''
  TOOL_LIST.forEach((t, i) => {
    if (i === 2 || i === 6) strip.insertAdjacentHTML('beforeend', '<span class="divider"></span>')
    const b = document.createElement('button')
    b.id = `tool-${t.id}`
    b.innerHTML = icon(t.id)
    b.title = `${t.name} (${t.key.toUpperCase()})`
    b.setAttribute('aria-label', t.name)
    b.setAttribute('aria-pressed', String(state.tool === t.id))
    b.addEventListener('click', () => setTool(t.id))
    strip.appendChild(b)
  })
  const chip = document.createElement('button')
  chip.className = 'chip'
  chip.title = 'Colour (D black, X black/white)'
  chip.style.background = state.color
  chip.addEventListener('click', () => $('colorInput')?.click())
  strip.appendChild(chip)
}

// ---- UI: options bar -----------------------------------------------------------------------
function renderOptions() {
  if (is3d) return studio.renderOptions()
  const bar = $('options')
  bar.innerHTML = ''
  if (ft.active) { renderTransformOptions(bar); return }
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
  add(`<span class="toolname">${t.name}</span>`)

  if (t.id === 'brush' || t.id === 'hover') {
    const holder = t.id === 'hover' ? state.hover : state.brush
    if (t.id === 'hover') {
      const st = tools.hover.status
      add(`<span id="opt-ink" class="pill ${st}">${st === 'inking' ? '● Inking' : st === 'lifted' ? '❚❚ Paused: release D' : 'Paused: click to draw'}</span>`)
    }
    select('Brush', 'opt-preset', holder.preset, Object.entries(PRESETS).map(([k, v]) => [k, v.name]),
      v => { holder.preset = v; renderOptions() })
    const name = holder.preset, ps = state.presets[name]
    if (name === 'round') {
      slider('Size', 'opt-size', ps.size, 1, 300, 'px', v => { ps.size = v })
      slider('Opacity', 'opt-opacity', ps.opacity, 5, 100, '%', v => { ps.opacity = v })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
      toggle('opt-pressure', 'Pressure', state.brush.pressure, 'Width follows stylus pressure, or mouse speed', () => { state.brush.pressure = !state.brush.pressure })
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
    }
    if (name === 'marker') {
      slider('Size', 'opt-size', ps.size, 2, 80, 'px', v => { ps.size = v })
      slider('Angle', 'opt-angle', ps.angle, 0, 180, '°', v => { ps.angle = v })
      slider('Opacity', 'opt-opacity', ps.opacity, 10, 100, '%', v => { ps.opacity = v })
      slider('Smoothing', 'opt-smoothing', ps.smoothing, 0, 100, '%', v => { ps.smoothing = v })
      toggle('opt-pressure', 'Pressure', state.brush.pressure, 'Width follows stylus pressure, or mouse speed', () => { state.brush.pressure = !state.brush.pressure })
    }
    if (name === 'stitch') {
      select('Type', 'opt-stitch-type', ps.type, [['single', 'Single needle'], ['double', 'Double needle'], ['zigzag', 'Zigzag']],
        v => { ps.type = v; renderOptions() })
      slider('Stitch', 'opt-stitch', ps.stitch, 2, 16, 'px', v => { ps.stitch = v })
      if (ps.type !== 'zigzag') slider('Gap', 'opt-gap', ps.gap, 1, 10, 'px', v => { ps.gap = v })
      if (ps.type !== 'single') slider(ps.type === 'zigzag' ? 'Width' : 'Needle gap', 'opt-needle', ps.needle, 2, 20, 'px', v => { ps.needle = v })
      slider('Weight', 'opt-weight', ps.weight, 0.5, 4, 'px', v => { ps.weight = v }, 0.1)
    }
  }
  if (t.id === 'eraser') {
    slider('Size', 'opt-size', state.eraser.size, 1, 300, 'px', v => { state.eraser.size = v })
    select('Mode', 'opt-mode', state.eraser.mode, [['area', 'Area'], ['path', 'Path'], ['object', 'Object']],
      v => { state.eraser.mode = v })
    toggle('opt-pressure', 'Pressure', state.eraser.pressure, 'Size follows stylus pressure, or mouse speed', () => { state.eraser.pressure = !state.eraser.pressure })
  }
  if (t.id === 'pen') slider('Stroke', 'opt-stroke', state.pen.width, 0.5, 40, 'px', v => { state.pen.width = v })
  if (t.id === 'direct' && directPath) {
    const sp = state.stitchPath
    add('<button id="opt-stitch-along" class="text" title="Add a topstitch beside this path, with the Topstitch brush settings">Stitch along path</button>')
      .addEventListener('click', () => tools.direct.stitchAlongPath())
    slider('Distance', 'opt-distance', sp.distance, 0, 30, 'px', v => { sp.distance = v })
    select('Side', 'opt-side', sp.side, [[1, 'Left'], [-1, 'Right']], v => { sp.side = Number(v) })
  }
  if (t.id === 'move' || t.id === 'direct') {
    add('<button id="opt-transform" class="text" title="Free Transform: move, scale, rotate (Ctrl/Cmd+T)">Free Transform</button>')
      .addEventListener('click', ftStart)
  }
  if (t.id === 'pen') {
    const b = add(`<button id="opt-fill" class="text" aria-pressed="${state.pen.fill}" title="Fill closed shapes with the current colour">Fill</button>`)
    b.addEventListener('click', () => { state.pen.fill = !state.pen.fill; renderOptions() })
  }
  if (['brush', 'hover', 'eraser', 'pen'].includes(t.id)) {
    add('<span class="sep"></span>')
    const b = add(`<button id="opt-symmetry" class="text" aria-pressed="${state.symmetry}" title="Butterfly symmetry: mirror across the vertical centre line">⟷ Symmetry</button>`)
    b.addEventListener('click', () => { state.symmetry = !state.symmetry; refreshCursor(); renderOptions() })
  }
  if (t.id === 'scope') {
    add(`<span class="readout">${doc.scope ? `${doc.scope.w} × ${doc.scope.h} px` : 'No scope set'}</span>`)
    const fit = add('<button id="opt-scope-fit" class="text" title="Fit the view to the scope (Ctrl/Cmd+0)">Fit view</button>')
    fit.disabled = !doc.scope; fit.addEventListener('click', fitView)
    const clear = add('<button id="opt-scope-clear" class="text" title="Remove the scope">Clear scope</button>')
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
  renderColor(); renderTools()
  if (is3d) { studio.setColor(state.color); return }
  // Recolour what is selected, as Illustrator does.
  const items = selection.length ? selection : directPath ? [directPath] : []
  if (items.length) {
    for (const it of items) {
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
function renderLayers() {
  const list = $('layerList')
  list.innerHTML = ''
  for (const layer of contentLayers().slice().reverse()) {
    const li = document.createElement('li')
    li.className = layer === activeLayer ? 'active' : ''
    li.innerHTML = `
      <button class="vis ${layer.visible ? '' : 'off'}" title="${layer.visible ? 'Hide' : 'Show'} layer" aria-label="Toggle visibility">${icon('eye', 16)}</button>
      <button class="lock ${layer.locked ? '' : 'off'}" title="${layer.locked ? 'Unlock' : 'Lock'} layer" aria-label="Toggle lock">${icon('lock', 16)}</button>
      <span class="name"></span>`
    li.querySelector('.name').textContent = layer.name
    li.querySelector('.vis').addEventListener('click', ev => { ev.stopPropagation(); layer.visible = !layer.visible; commit() })
    li.querySelector('.lock').addEventListener('click', ev => { ev.stopPropagation(); layer.locked = !layer.locked; commit() })
    li.addEventListener('click', () => { activeLayer = layer; clearSelection(); refresh() })
    li.querySelector('.name').addEventListener('dblclick', () => {
      const input = document.createElement('input')
      input.value = layer.name; input.setAttribute('aria-label', 'Layer name')
      li.querySelector('.name').replaceWith(input); input.focus(); input.select()
      const done = () => { const v = input.value.trim(); if (v && v !== layer.name) { layer.name = v; commit() } else refresh() }
      input.addEventListener('blur', done)
      input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = layer.name; input.blur() } })
    })
    list.appendChild(li)
  }

  const op = $('layerOpacity')
  const pct = Math.round((activeLayer?.opacity ?? 1) * 100)
  op.innerHTML = `<label for="layerOpacityInput">Opacity <input type="range" id="layerOpacityInput" min="0" max="100" value="${pct}"><span>${pct}%</span></label>`
  const input = op.querySelector('input'), label = op.querySelector('span')
  input.addEventListener('input', () => { if (activeLayer) activeLayer.opacity = input.value / 100; label.textContent = `${input.value}%` })
  input.addEventListener('change', commit)

  const buttons = $('layerButtons')
  if (!buttons.childElementCount) {
    const make = (name, title, fn) => {
      const b = document.createElement('button'); b.innerHTML = icon(name, 16); b.title = title
      b.setAttribute('aria-label', title); b.addEventListener('click', fn); buttons.appendChild(b)
    }
    make('plus', 'New layer', () => { addLayer(layerNameSuggestion('Layer')); commit() })
    make('up', 'Move layer up', () => moveLayer(1))
    make('down', 'Move layer down', () => moveLayer(-1))
    make('trash', 'Delete layer', deleteLayer)
  }
}

function moveLayer(dir) {
  const layers = contentLayers(), i = layers.indexOf(activeLayer), j = i + dir
  if (i < 0 || j < 0 || j >= layers.length) return
  if (dir > 0) activeLayer.insertAbove(layers[j]); else activeLayer.insertBelow(layers[j])
  commit()
}

function deleteLayer() {
  const layers = contentLayers()
  if (!activeLayer) return
  const i = layers.indexOf(activeLayer)
  for (const it of activeLayer.getItems({ match: () => true })) if (it.data?.twin) unlinkTwin(it)
  activeLayer.remove()
  const left = contentLayers()
  activeLayer = left[Math.max(0, i - 1)] || addLayer('Layer 1', boardLayer)
  clearSelection()
  commit()
}

// ---- refresh ------------------------------------------------------------------------------------
function say(text) { $('status').textContent = text }

function refreshStatus() {
  if (is3d) return
  if (ft.active) ftDraw()
  $('zoomLabel').textContent = `${Math.round(view.zoom * 100)}%`
  const a = exportArea()
  $('sizeLabel').textContent = doc.scope ? `Scope ${a.w} × ${a.h} px`
    : doc.mode === 'sheet' ? `Sheet ${a.w} × ${a.h} px` : 'Infinite canvas'
}

function refresh() {
  if (is3d) return
  renderLayers()
  refreshStatus()
  const any = hasContent()
  for (const id of ['copyPng', 'copySvg', 'send']) $(id).disabled = !any
}

// ---- Export ▾ (save as a file) -------------------------------------------------------------------
// Copy stays PNG and SVG (what browsers can put on the clipboard); everything else is saved.
let exportTransparent = false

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
    let blob, ext = format
    if (is3d) {
      const out = await studio.exportFile(format)
      if (!out) { say('Nothing to export yet.'); return }
      blob = out.blob; ext = out.ext
    } else if (format === 'png') blob = await new Promise(async r => (await toPngCanvas({ transparent: exportTransparent })).toBlob(r, 'image/png'))
    else if (format === 'jpeg') { blob = await new Promise(async r => (await toPngCanvas()).toBlob(r, 'image/jpeg', 0.92)); ext = 'jpg' }
    else if (format === 'svg') blob = new Blob([toSvg({ transparent: exportTransparent })], { type: 'image/svg+xml' })
    else if (format === 'pdf') blob = await sheetToPdf(paper, contentLayers(), exportArea(), { transparent: exportTransparent })
    await saveFile(`${is3d ? 'drampt-3d' : 'drampt'}-${stampNow()}.${ext}`, blob)
    say(`Exported ${src.name} as ${ext.toUpperCase()}.`)
  } catch (err) {
    console.error(err)
    say(err && err.code === 'declined' ? '' : `Couldn't export as ${format.toUpperCase()}.`)
  }
}

function closeExportMenu() { $('exportMenu')?.remove() }
function openExportMenu() {
  if ($('exportMenu')) { closeExportMenu(); return }
  const r = $('exportBtn').getBoundingClientRect()
  const menu = document.createElement('div')
  menu.id = 'exportMenu'; menu.className = 'menu'; menu.setAttribute('role', 'menu')
  Object.assign(menu.style, { left: `${r.left}px`, top: `${r.bottom + 4}px` })
  const head = t => menu.insertAdjacentHTML('beforeend', `<span class="menuhead">${t}</span>`)
  const item = (id, label, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = label; b.setAttribute('role', 'menuitem'); b.addEventListener('click', fn); menu.appendChild(b) }
  if (is3d) {
    head('3D model')
    item('export-glb', 'GLB: Blender, web, AR', () => exportAs('glb'))
    item('export-obj', 'OBJ: CLO3D, Marvelous, Blender, ZBrush', () => exportAs('obj'))
    item('export-stl', 'STL: 3D printing', () => exportAs('stl'))
    item('export-usdz', 'USDZ: Apple AR (iPhone, iPad)', () => exportAs('usdz'))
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
    const t = document.createElement('label'); t.className = 'menucheck'
    t.innerHTML = `<input type="checkbox" id="export-transparent" ${exportTransparent ? 'checked' : ''}> Transparent background (PNG, SVG, PDF)`
    t.querySelector('input').addEventListener('change', e => { exportTransparent = e.target.checked })
    menu.appendChild(t)
  }
  menu.insertAdjacentHTML('beforeend', '<span class="menunote">Copy puts PNG or SVG on the clipboard; browsers can\'t copy 3D models, so those are saved as files.</span>')
  document.body.appendChild(menu)
}
$('exportBtn').addEventListener('click', openExportMenu)
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#exportMenu') && !ev.target.closest('#exportBtn')) closeExportMenu() })

// ---- 2D / 3D ----------------------------------------------------------------------------------------
// The 3D studio (studio3d.js and three.js) loads the first time you switch to it.
let studio = null
let is3d = false

// The closed outline of a 2D item as sheet points, for 3D's "From your drawing".
function shapePointsOf(item) {
  let path = item
  if (path instanceof paper.Group) {
    const paths = path.getItems({ match: it => it instanceof paper.Path || it instanceof paper.CompoundPath })
    path = paths.sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0]
  }
  if (path instanceof paper.CompoundPath) path = [...path.children].sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0]
  if (!(path instanceof paper.Path)) return null
  const p = path.clone({ insert: false })
  p.closed = true
  p.flatten(2)
  let pts = p.segments.map(seg => [Math.round(seg.point.x * 10) / 10, Math.round(seg.point.y * 10) / 10])
  if (pts.length > 160) { const k = Math.ceil(pts.length / 160); pts = pts.filter((_, i) => i % k === 0) }
  return pts.length >= 3 ? pts : null
}

const studio3dContext = () => ({
  $, say,
  getColor: () => state.color,
  scopeAspect: () => doc.scope ? doc.scope.w / doc.scope.h : null,
  pick2DShape() {
    const item = selection[0] || (directPath ? topItem(directPath) : null)
    if (!item) return null
    const points = shapePointsOf(item)
    if (!points) return null
    if (!item.data.uid) item.data.uid = nextUid()
    return { uid: item.data.uid, points }
  },
  find2DShape(uid) { const item = findByUid(uid); return item ? shapePointsOf(item) : null },
  // Every selected 2D item that has a closed outline, in the order selected (for Loft).
  pick2DShapes() {
    return selection.map(item => ({ item, points: shapePointsOf(item) })).filter(s => s.points)
      .map(({ item, points }) => { if (!item.data.uid) item.data.uid = nextUid(); return { uid: item.data.uid, points } })
  },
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
  $('panelLayers').hidden = is3d; $('panel3d').hidden = !is3d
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
$('newSheet').addEventListener('click', () => {
  finishPen(); clearSelection()
  for (const l of contentLayers()) l.remove()
  activeLayer = null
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
}

// For the test page and for automated checks.
window.drampt = { exportAs, sheetToPdf: () => sheetToPdf(paper, contentLayers(), exportArea()), toSvg, toPngBlob, hasContent, setTool, state, doc, project, say, commit, undo, redo, exportArea,
  layer: () => activeLayer, set3D, is3d: () => is3d, select: items => select(items) }

start()
