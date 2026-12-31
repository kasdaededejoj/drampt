// drampt 3D: a design and lighting studio beside the 2D sheet.
//
// Build forms from primitives, a dress form, or your own 2D shapes (extrude,
// inflate, revolve), give them fabric or metal finishes, shape them (Edit mode),
// emboss ornament on them (Relief), light them, and render views to draw over.
// Not a cloth simulator. Outliner folders group objects (Ctrl/Cmd+G).
//
// Loaded by app.js the first time you switch to 3D. Everything here is drawn
// from a list of plain descriptions (one per object or light), which is what
// undo, autosave and duplicate work on. Units: 1 = 1 cm.

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { subdivide, applyDeformers, sculptGeometry, unpackOffsets, loftGeometry, mergeByPosition, flipsOf, symToggles, symAxes, SYM_COLORS, SYM_TITLES } from './shape3d.js'
import { createEditMode, tabsFor } from './editmode3d.js'
import { createReliefManager, METALS, keepOnly, referencedKeys, persist, restorePersisted, objZip } from './relief3d.js'
import { SETS, MOODS, setDefaults, buildSet } from './sets3d.js'
import { createCameraTools, cameraBody } from './camera3d.js'
import { createDrawTool, tubeGeometry, SECTION_LIST, SECTION_SAY, FORM_SAY } from './draw3d.js'
import { createHighlighter } from './highlight3d.js'

const STORE_KEY = 'drampt.scene.v1'
const HISTORY_LIMIT = 50
const ACCENT = 0x3b8cf6
const DEG = Math.PI / 180

const FINISHES = {
  cotton: { name: 'Matte cotton', roughness: 0.95, sheen: 0.3, sheenRoughness: 0.8 },
  satin: { name: 'Satin', roughness: 0.35, sheen: 1, sheenRoughness: 0.3 },
  leather: { name: 'Leather', roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 },
  denim: { name: 'Denim', roughness: 0.9, twill: true },
  rubber: { name: 'Rubber', roughness: 0.7 },
  metal: { name: 'Metal hardware', metalness: 1, roughness: 0.25 },
  sheer: { name: 'Sheer', roughness: 0.4, transmission: 0.6, thickness: 0.2, sheer: true },
  // metal relief finishes (their colour is set when chosen)
  ...Object.fromEntries(Object.entries(METALS).map(([k, m]) => [k, { name: m.name, metalness: 1, roughness: m.roughness }])),
}

// Each file format's own unit (drampt works in centimetres): GLB and USDZ are in metres by their
// specifications; STL and OBJ carry no unit, and slicers and garment apps read them as millimetres.
const FILE_UNITS = { glb: { scale: 0.01, name: 'metres' }, usdz: { scale: 0.01, name: 'metres' },
  stl: { scale: 10, name: 'millimetres' }, obj: { scale: 10, name: 'millimetres' } }
// Reading a file: its format's unit first; if that gives a size no garment, body or accessory has
// (under 2 mm or over 10 m), the file used another unit, so the others are tried in turn.
const READ_UNITS = { glb: [100, 1], gltf: [100, 1], stl: [0.1, 100, 1], obj: [0.1, 100, 1] }
const UNIT_NAMES = { 100: 'metres', 1: 'centimetres', 0.1: 'millimetres' }

const LIGHTING = { set: 'From the set', studio: 'Studio', sun: 'Sun', runway: 'Runway', flat: 'Flat' }

const PRIMITIVES = {
  box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus', plane: 'Plane', capsule: 'Capsule',
}

const VIEWS = { persp: 'Perspective', front: 'Front', back: 'Back', left: 'Left', right: 'Right', top: 'Top' }

const TOOLS = [
  { id: 'select', key: 'v', name: 'Select', hint: 'Click an object to select it, Shift-click to add. Right-drag orbits, Space-drag pans, scroll or pinch zooms. F frames.' },
  { id: 'move', key: 'w', name: 'Move', hint: 'Drag the arrows or planes to move. Hold Ctrl to snap to 1 cm.' },
  { id: 'rotate', key: 'e', name: 'Rotate', hint: 'Drag a ring to rotate. Hold Ctrl to snap to 15°.' },
  { id: 'scale', key: 'r', name: 'Scale', hint: 'Drag a handle to scale; the centre cube scales evenly. Hold Ctrl to snap to 10 %.' },
  { id: 'draw', key: 'd', name: 'Draw', hint: 'Ink: lines stay lines in space. Start or end a stroke on a line to join it at its depth; turn the view and keep drawing. E erases, Shift keeps the sheet. Forms: a closed outline becomes a form, an open line a tube. Alt + right-drag sizes.' },
  { id: 'orbit', key: 'o', name: 'Orbit', hint: 'Drag to orbit around the scene (good on a touchpad).' },
  { id: 'pan', key: null, name: 'Pan', hint: 'Drag to pan. Hold Space with any tool to pan.' },
  { id: 'walk', key: '`', name: 'Walk', hint: 'W/A/S/D to move at eye height (Shift faster); the mouse looks around, or drag. Esc stops. With a camera selected, ＋ Shot keeps the view.' },
  { id: 'dolly', key: 'z', name: 'Zoom', hint: 'Click to zoom in, Alt-click to zoom out, or drag up or down. With any tool, hold Z and click or drag. Scroll or pinch also zooms.' },
]

const ICONS = {
  select: '<path d="M5 3l12 8-5.5 1.2L15 19l-2.2 1-3.4-6.6L5 17z" fill="currentColor"/>',
  move: '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  rotate: '<path d="M19 12a7 7 0 11-2.1-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M17.5 3v4.5H13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  scale: '<rect x="3" y="10" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 13l9-9M14 4h6v6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  draw: '<path d="M4 20l1.2-4.6L16.5 4.1a1.9 1.9 0 012.7 0l.7.7a1.9 1.9 0 010 2.7L8.6 18.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.5 6l3.5 3.5" stroke="currentColor" stroke-width="1.6"/>',
  orbit: '<ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M19 8.5l2 1-1.6 1.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  pan: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v7c0 4-2.5 7-6.5 7S5 17.5 4 15l-1-3a1.5 1.5 0 012.6-1.4L8 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  walk: '<circle cx="13" cy="4" r="2" fill="currentColor"/><path d="M12 8l-3 4 3 2-1 6M12 8l3 3 3 1M9 12l-3 1M12 14l3 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  dolly: '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.5 14.5L20 20M7.5 10h5M10 7.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
}

let uidCounter = 1
const uid = () => `o${Date.now().toString(36)}${(uidCounter++).toString(36)}`
const round1 = v => Math.round(v * 10) / 10

// ---- geometry ------------------------------------------------------------------------

function primitiveGeometry(type) {
  switch (type) {
    case 'box': return new THREE.BoxGeometry(60, 60, 60)
    case 'sphere': return new THREE.SphereGeometry(30, 48, 32)
    case 'cylinder': return new THREE.CylinderGeometry(25, 25, 70, 48)
    case 'cone': return new THREE.ConeGeometry(30, 70, 48)
    case 'torus': return new THREE.TorusGeometry(30, 10, 24, 64)
    case 'plane': return new THREE.PlaneGeometry(100, 100)
    case 'capsule': return new THREE.CapsuleGeometry(20, 60, 8, 32)
  }
  return new THREE.BoxGeometry(60, 60, 60)
}

// A dress form: a lathed torso with an oval cross-section, on a pole and base.
// Circumferences in cm; the oval is 0.72 as deep as it is wide.
function dressFormParts(p, material) {
  const r = c => c / (Math.PI * 1.72)
  const bust = r(p.bust), waist = r(p.waist), hip = r(p.hip), h = p.height
  const profile = [
    [0.01, 0], [hip * 0.88, 0], [hip, h * 0.14], [hip * 0.97, h * 0.28], [waist, h * 0.52],
    [bust, h * 0.75], [bust * 0.92, h * 0.84], [bust * 0.7, h * 0.92], [6.5, h * 0.97], [5.5, h * 1.06], [0.01, h * 1.08],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const smooth = new THREE.SplineCurve(profile).getPoints(60)   // a smooth body line through the measurements
  const torso = new THREE.Mesh(new THREE.LatheGeometry(smooth, 72), material)
  torso.scale.z = 0.72
  torso.position.y = 95
  const metal = new THREE.MeshPhysicalMaterial({ color: 0x2b2b2b, metalness: 1, roughness: 0.35 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 95, 16), metal)
  pole.position.y = 47.5
  const base = new THREE.Mesh(new THREE.CylinderGeometry(22, 24, 3, 48), metal)
  base.position.y = 1.5
  for (const m of [torso, pole, base]) { m.castShadow = true; m.receiveShadow = true }
  return [torso, pole, base]
}

// A full-body model from measurements (cm), in a relaxed A-pose, standing on y = 0.
// Lathed parts like the dress form; the torso comes first (Edit mode and Relief work on it).
function modelParts(p, material) {
  const r = c => c / (Math.PI * 1.72)
  const H = p.height, crotch = p.inseam, armpit = H * 0.735, shoulderY = H * 0.815, neckY = H * 0.84
  const hip = r(p.hip), waist = r(p.waist), bust = r(p.bust)
  const lathe = (pts, n = 48) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), n)
  const part = (geo, pos, rot = [0, 0, 0], zScale = 1) => {
    const m = new THREE.Mesh(geo, material); m.position.set(...pos); m.rotation.set(...rot); m.scale.z = zScale
    m.castShadow = m.receiveShadow = true; return m
  }
  const torso = part(lathe([[0.01, crotch - 2], [hip * 0.78, crotch], [hip, crotch + (H * 0.53 - crotch) * 0.6], [hip * 0.97, H * 0.53], [waist, H * 0.615],
    [bust, H * 0.7], [bust * 0.95, armpit], [r(p.bust * 0.9), H * 0.79], [6.2, neckY], [0.01, neckY + 0.5]]), [0, 0, 0], [0, 0, 0], 0.7)
  const shoulders = part(new THREE.CapsuleGeometry(5.5, Math.max(1, p.shoulder - 11), 8, 24), [0, shoulderY - 2, 0], [0, 0, Math.PI / 2], 0.85)
  const neck = part(new THREE.CylinderGeometry(5.2, 6, H * 0.06, 24), [0, neckY + H * 0.02, 0])
  const head = part(new THREE.SphereGeometry(1, 32, 24), [0, H * 0.935, 1])
  head.scale.set(H * 0.046, H * 0.065, H * 0.056)
  const thigh = p.hip * 0.6 / (2 * Math.PI)
  const leg = side => part(lathe([[0.01, 0], [3.6, 2], [3.4, 8], [5.6, crotch * 0.32], [4.6, crotch * 0.5], [5.8, crotch * 0.62], [thigh, crotch * 0.92], [thigh * 0.9, crotch], [0.01, crotch + 1]]),
    [side * hip * 0.42, 0, 0])
  const foot = side => { const f = part(new THREE.CapsuleGeometry(3.8, 14, 6, 16), [side * hip * 0.45, 3.6, 5]); f.rotation.x = Math.PI / 2; f.scale.set(1, 1, 0.75); return f }
  const arm = side => {
    const g = lathe([[0.01, -p.arm - 7], [2.6, -p.arm - 5], [2.8, -p.arm], [3.3, -p.arm * 0.78], [4.4, -p.arm * 0.5], [5, -p.arm * 0.2], [5.2, 0], [0.01, 1]], 32)
    return part(g, [side * (p.shoulder / 2 - 1), shoulderY - 2, 0], [0, 0, side * 0.32])
  }
  return [torso, shoulders, neck, head, leg(-1), leg(1), foot(-1), foot(1), arm(-1), arm(1)]
}

// Sheet points (px) → centred cm, y up.
function shapePoints(src) {
  const f = src.scale / 100
  const xs = src.points.map(p => p[0]), ys = src.points.map(p => p[1])
  const [cx, cy] = src.center || [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  return { pts: src.points.map(([x, y]) => new THREE.Vector2((x - cx) * f, -(y - cy) * f)), cx, cy, f }
}

function extrudeGeometry(src) {
  const { pts } = shapePoints(src)
  const bevel = Math.min(src.bevel ?? 0.6, src.depth / 2.5)
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth: src.depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8,
  })
  geo.translate(0, 0, -src.depth / 2)
  return geo
}

// A padded form: the flat shape, subdivided, then lifted by sqrt(distance to
// the edge) so it bulges in the middle and meets itself at the rim, front and back.
function inflateGeometry(src) {
  const { pts } = shapePoints(src)
  const base = new THREE.ShapeGeometry(new THREE.Shape(pts), 1).toNonIndexed()
  let tris = Array.from(base.attributes.position.array)
  for (let level = 0; level < 4; level++) {
    const next = []
    for (let i = 0; i < tris.length; i += 9) {
      const a = tris.slice(i, i + 3), b = tris.slice(i + 3, i + 6), c = tris.slice(i + 6, i + 9)
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0]
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      next.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca)
    }
    tris = next
  }
  const edgeDistance = (x, y) => {
    let best = Infinity
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length]
      const dx = q.x - p.x, dy = q.y - p.y, len2 = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / len2))
      best = Math.min(best, Math.hypot(x - (p.x + t * dx), y - (p.y + t * dy)))
    }
    return best
  }
  const n = tris.length / 3
  const d = new Float32Array(n)
  let maxD = 0
  for (let v = 0; v < n; v++) { d[v] = edgeDistance(tris[v * 3], tris[v * 3 + 1]); maxD = Math.max(maxD, d[v]) }
  const front = new Float32Array(tris.length), back = new Float32Array(tris.length)
  for (let v = 0; v < n; v++) {
    const z = src.depth * Math.sqrt(d[v] / (maxD || 1))
    front.set([tris[v * 3], tris[v * 3 + 1], z], v * 3)
  }
  for (let t = 0; t < n; t += 3) {   // the back: mirrored in z, winding reversed
    for (const [to, from] of [[0, 0], [1, 2], [2, 1]]) {
      const v = t + from
      back.set([front[v * 3], front[v * 3 + 1], -front[v * 3 + 2]], (t + to) * 3)
    }
  }
  const all = new Float32Array(front.length + back.length)
  all.set(front); all.set(back, front.length)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(all, 3))
  smoothNormals(geo)
  return geo
}

// Normals averaged over every triangle that shares a position, so the form looks smooth.
function smoothNormals(geo) {
  const pos = geo.attributes.position.array, count = pos.length / 3
  const sums = new Map(), key = i => `${Math.round(pos[i * 3] * 100)},${Math.round(pos[i * 3 + 1] * 100)},${Math.round(pos[i * 3 + 2] * 100)}`
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3()
  for (let i = 0; i < count; i += 3) {
    a.fromArray(pos, i * 3); b.fromArray(pos, i * 3 + 3); c.fromArray(pos, i * 3 + 6)
    nrm.subVectors(c, b).cross(a.clone().sub(b))
    for (let k = 0; k < 3; k++) {
      const s = sums.get(key(i + k)) || [0, 0, 0]
      s[0] += nrm.x; s[1] += nrm.y; s[2] += nrm.z
      sums.set(key(i + k), s)
    }
  }
  const normals = new Float32Array(pos.length)
  for (let i = 0; i < count; i++) {
    const [x, y, z] = sums.get(key(i)), l = Math.hypot(x, y, z) || 1
    normals.set([x / l, y / l, z / l], i * 3)
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
}

// Spin the right half of the shape around its vertical centre line.
function revolveGeometry(src) {
  const { f, cx, cy } = shapePoints(src)
  let side = src.points.filter(([x]) => x >= cx - 0.5)
  if (side.length < 2) side = src.points.filter(([x]) => x <= cx + 0.5).map(([x, y]) => [2 * cx - x, y])   // a profile drawn left of the line
  const half = side
    .map(([x, y]) => new THREE.Vector2(Math.max(0.05, (x - cx) * f), -(y - cy) * f))
    .sort((p, q) => p.y - q.y)
  const profile = half.filter((p, i) => i === 0 || Math.abs(p.y - half[i - 1].y) > 0.05)
  if (profile.length < 2) return new THREE.SphereGeometry(5)
  return new THREE.LatheGeometry(profile, 64)
}

// A mesh stored inside its description (imported models): base64 positions and indices.
const b64 = buf => { const bytes = new Uint8Array(buf.buffer || buf); let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t) }
const unb64 = (text, Type) => { const bin = atob(text), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new Type(bytes.buffer) }
function storedMesh(m) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(unb64(m.pos, Float32Array), 3))
  geo.setIndex(new THREE.BufferAttribute(unb64(m.idx, Uint32Array), 1))
  geo.computeVertexNormals()
  return geo
}

// The shape stack on top of a base geometry: cage (replaces it), deformers, sculpt.
function shaped(desc, base) {
  const sh = desc.shape || {}
  let geo = sh.cage ? subdivide(sh.cage) : base
  if (sh.deform?.length) geo = applyDeformers(geo === base ? base.clone() : geo, sh.deform)
  if (sh.sculpt) {
    const dense = sculptGeometry(geo), pos = dense.attributes.position.array, off = unpackOffsets(sh.sculpt.offsets)
    if (off.length === pos.length) { for (let i = 0; i < pos.length; i++) pos[i] += off[i]; dense.computeVertexNormals(); geo = dense }
  }
  return geo
}

// ---- materials --------------------------------------------------------------------------

let twillTexture = null
function twill() {
  if (twillTexture) return twillTexture
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 64, 64)
  g.strokeStyle = 'rgb(90,90,255)'; g.lineWidth = 3
  for (let i = -64; i < 128; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke() }
  twillTexture = new THREE.CanvasTexture(c)
  twillTexture.wrapS = twillTexture.wrapT = THREE.RepeatWrapping
  twillTexture.repeat.set(8, 8)
  return twillTexture
}

const textureCache = new Map()
let onTextureLoad = () => {}
function imageTexture(dataUrl, scale) {
  let tex = textureCache.get(dataUrl)
  if (!tex) {
    tex = new THREE.TextureLoader().load(dataUrl, () => onTextureLoad())
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    textureCache.set(dataUrl, tex)
  }
  const t = tex.clone()
  t.repeat.set(scale, scale)
  t.needsUpdate = true
  return t
}

function makeMaterial(m) {
  const f = FINISHES[m.finish] || FINISHES.cotton
  const mat = new THREE.MeshPhysicalMaterial({
    color: m.color, roughness: f.roughness ?? 0.8, metalness: f.metalness ?? 0,
    sheen: f.sheen ?? 0, sheenRoughness: f.sheenRoughness ?? 0.5, sheenColor: new THREE.Color(m.color),
    clearcoat: f.clearcoat ?? 0, clearcoatRoughness: f.clearcoatRoughness ?? 0,
    transmission: f.transmission ?? 0, thickness: f.thickness ?? 0,
    side: f.sheer || m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  })
  if (f.twill) { mat.normalMap = twill(); mat.normalScale.set(0.6, 0.6) }
  if (m.texture) mat.map = imageTexture(m.texture, m.texScale || 1)
  return mat
}

// ---- the studio -----------------------------------------------------------------------------

export function mount(ctx) {
  const { $ } = ctx
  const canvas = $('stage3d')
  const wrap = $('stageWrap')

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, document.body.classList.contains('phone') ? 1.5 : 2))   // (a phone: less to draw, cooler)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.85
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const relief = createReliefManager(renderer)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

  const persp = new THREE.PerspectiveCamera(35, 1, 1, 20000)
  persp.position.set(140, 150, 330)
  const ortho = new THREE.OrthographicCamera(-100, 100, 100, -100, -10000, 10000)
  let camera = persp, viewName = 'persp'

  // Draw only when something changed: no work (or battery) spent on a still scene.
  let dirty = true
  const invalidate = () => { dirty = true }
  onTextureLoad = invalidate

  const controls = new OrbitControls(camera, canvas)
  controls.addEventListener('change', invalidate)
  controls.target.set(0, 90, 0)
  controls.enableDamping = true
  controls.enableZoom = true
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
  controls.update()

  const gizmo = new TransformControls(camera, canvas)
  gizmo.setSize(0.9)
  const gizmoHelper = gizmo.getHelper()
  scene.add(gizmoHelper)
  gizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; if (!e.value) afterGizmo() })
  gizmo.addEventListener('change', invalidate)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShadowMaterial({ opacity: 0.22 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  ground.material.depthWrite = false   // (so a piece's outline shows where it meets the floor)
  scene.add(ground)
  const grid = new THREE.GridHelper(600, 60, 0xb8b6b1, 0xd3d1cc)
  grid.material.transparent = true; grid.material.opacity = 0.6
  scene.add(grid)

  const presetLights = new THREE.Group()
  scene.add(presetLights)
  const world = new THREE.Group()   // everything the person made
  scene.add(world)
  const helpers = new THREE.Group()  // light handles' outlines, the gizmo's companions
  scene.add(helpers)
  const outlines = new THREE.Group() // highlighting: selected and hovered pieces (highlight3d.js)
  scene.add(outlines)
  const symPlanes = new THREE.Group() // where the mirrors are, while symmetry is in use
  scene.add(symPlanes)

  // ---- state
  let descs = []                                  // one plain description per object or light
  let settings = { lighting: 'studio', sunAngle: 40, sunHeight: 55, background: '#e9e8e4', ground: true, set: setDefaults('none') }
  let selected = []                               // ids
  let tool = 'select'
  let current = null
  const undoStack = [], redoStack = []
  const objects = new Map()                       // id → Object3D
  const mirrors = new Map()                       // id → { copies, mats }: its mirror images (Mirror on X, Y, Z)
  let visible = false
  let spaceHeld = false

  // ---- building the scene from descriptions
  // Relief shows outside Edit mode and on its own tab (Points, Curves and Sculpt work on the plain surface).
  const showsRelief = desc => desc.relief && !(edit?.active && edit.id === desc.id && edit.tab !== 'relief')

  function build(desc) {
    let obj
    if (desc.type === 'folder') {
      obj = new THREE.Group()
      obj.userData.folder = true
    } else if (desc.type === 'camera') {
      obj = cameraBody(desc)
    } else if (desc.type === 'light') {
      obj = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12),
        new THREE.MeshBasicMaterial({ color: desc.color }))
      let light
      if (desc.kind === 'sun') light = new THREE.DirectionalLight(desc.color, desc.intensity)
      else if (desc.kind === 'spot') {
        light = new THREE.SpotLight(desc.color, desc.intensity * 4000, 0, desc.angle * DEG, desc.penumbra, 1.6)
      } else light = new THREE.PointLight(desc.color, desc.intensity * 3000, 0, 1.6)
      light.castShadow = desc.castShadow
      light.shadow.mapSize.set(2048, 2048)
      light.shadow.radius = desc.softness
      light.shadow.bias = -0.0004; light.shadow.normalBias = 1.2
      if (light.shadow.camera.isOrthographicCamera) Object.assign(light.shadow.camera, { left: -200, right: 200, top: 200, bottom: -200, near: 1, far: 2000 })
      if (light.target) { light.target.position.set(0, 80, 0); scene.add(light.target) }
      obj.add(light)
      obj.userData.light = light
    } else {
      const material = makeMaterial(desc.material)
      // Metal shows what it reflects: give it the room at full strength, or it reads as dark grey.
      if (material.metalness === 1) { material.envMap = metalEnv(); material.envMapIntensity = 1.15 }
      obj = new THREE.Group()
      let parts
      if (desc.type === 'model') {
        parts = modelParts(desc.params, material)
        parts[0].geometry = shaped(desc, parts[0].geometry)
        if (showsRelief(desc)) { parts[0].material = material.clone(); relief.apply(parts[0], desc) }
      } else if (desc.type === 'dressform') {
        parts = dressFormParts(desc.params, material)
        parts[0].geometry = shaped(desc, parts[0].geometry)
        if (showsRelief(desc)) { parts[0].material = material.clone(); relief.apply(parts[0], desc) }
      } else {
        let geo
        if (desc.type === 'extrude') geo = extrudeGeometry(desc.source)
        else if (desc.type === 'inflate') geo = inflateGeometry(desc.source)
        else if (desc.type === 'revolve') geo = revolveGeometry(desc.source)
        else if (desc.type === 'loft') geo = loftGeometry(desc.sections, desc.scaleCm, desc.gap)
        else if (desc.type === 'imported' || desc.type === 'panel') geo = storedMesh(desc.mesh)
        else if (desc.type === 'tube' || desc.type === 'ink') geo = tubeGeometry(desc.tube)   // (Ink: a real 3D line, lit and shaded, with a finish)
        else geo = primitiveGeometry(desc.type)
        geo = shaped(desc, geo)
        if (['plane', 'extrude', 'inflate', 'imported', 'panel'].includes(desc.type) || desc.shape?.cage) material.side = THREE.DoubleSide
        const mesh = new THREE.Mesh(geo, material)
        mesh.castShadow = mesh.receiveShadow = true
        if (showsRelief(desc)) relief.apply(mesh, desc)
        parts = [mesh]
      }
      for (const p of parts) obj.add(p)
    }
    obj.userData.id = desc.id
    obj.position.fromArray(desc.position)
    obj.rotation.set(...desc.rotation.map(r => r * DEG))
    obj.scale.fromArray(desc.scale)
    obj.visible = !desc.hidden && (!isolated || isolated === desc.id || folderOf(desc.id)?.id === isolated || desc.type === 'light')
    return obj
  }

  // ---- folders (Outliner groups): a folder's description lists its children's ids
  let isolated = null                     // a folder shown alone (a view setting, not undone)
  const folderOf = id => descs.find(f => f.type === 'folder' && f.children.includes(id)) || null
  const containerFor = id => { const f = folderOf(id); return (f && objects.get(f.id)) || world }
  const shown = d => !d.hidden && !folderOf(d.id)?.hidden
  const solid = d => !['light', 'folder', 'camera'].includes(d.type)

  function rebuildAll() {
    gizmo.detach()
    for (const o of [...world.children]) {
      if (o.userData.light?.target) scene.remove(o.userData.light.target)
      world.remove(o)
    }
    objects.clear(); mirrors.clear()
    const ordered = [...descs.filter(d => d.type === 'folder'), ...descs.filter(d => d.type !== 'folder')]
    for (const d of ordered) {
      const o = build(d)
      containerFor(d.id).add(o); objects.set(d.id, o)
      addMirrors(d)
    }
    selected = selected.filter(id => objects.has(id))
    for (const id of mirrors.keys()) syncMirror(id)
    applyLighting()
    refreshSelection()
    edit?.afterRebuild()
    invalidate()
  }

  // `quiet`: while a slider or handle is being dragged, leave the panels alone.
  function rebuildOne(id, quiet = false) {
    const d = descs.find(x => x.id === id); if (!d) return
    if (d.type === 'folder') { rebuildAll(); return }
    const old = objects.get(id)
    if (old?.userData.light?.target) scene.remove(old.userData.light.target)
    if (old) old.parent?.remove(old)
    dropMirrors(id)
    const o = build(d); containerFor(id).add(o); objects.set(id, o)
    if (addMirrors(d)) syncMirror(id)
    if (!quiet) refreshSelection()   // (outlines follow a rebuilt piece by themselves)
    edit?.afterRebuild(id)
    invalidate()
  }

  // Mirror on X, Y and Z. A piece's `mirror` is { x, y, z, at, frame }: the axes, the point the
  // mirror planes cross at (world cm) and, when they follow a piece, that piece's turn (a
  // quaternion); no frame means square to the room. `true` (before 1.1.6) is X across the scene's
  // centre line. Each image is the piece reflected: it shares the geometry, so live edits show on
  // every side, and it exports with the piece.
  function mirrorSpec(d) {
    const m = d.mirror
    if (!m || d.type === 'light' || d.type === 'camera' || d.type === 'folder') return null
    const spec = m === true ? { x: true, at: [0, 0, 0] } : m
    return flipsOf(spec).length ? spec : null
  }
  const frameOf = spec => new THREE.Matrix4().compose(new THREE.Vector3(...(spec.at || [0, 0, 0])),
    spec.frame ? new THREE.Quaternion(...spec.frame) : new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
  function mirrorMats(spec) {
    const F = frameOf(spec), Fi = F.clone().invert()
    return flipsOf(spec).map(f => F.clone().multiply(new THREE.Matrix4().makeScale(...f)).multiply(Fi))
  }
  function addMirrors(d) {
    const spec = mirrorSpec(d); if (!spec) return false
    const mats = mirrorMats(spec)
    const copies = mats.map(() => { const m = build(d); m.matrixAutoUpdate = false; world.add(m); return m })
    mirrors.set(d.id, { copies, mats })
    return true
  }
  function dropMirrors(id) { const m = mirrors.get(id); if (m) { for (const c of m.copies) world.remove(c); mirrors.delete(id) } }
  // Where a new mirror's planes cross: the middle of the scene for X and Z (as Mirror X always
  // did), and for Y the middle height of the other pieces (or of this one, alone).
  // A piece's main part: its first mesh (a dress form's torso, not its stand), or the piece.
  const mainPart = o => o.children.find(c => c.isMesh) || o
  function defaultMirrorAt(d) {
    const box = new THREE.Box3()
    for (const x of descs) if (x.id !== d.id && solid(x) && shown(x)) { const o = objects.get(x.id); if (o) box.expandByObject(mainPart(o)) }
    if (box.isEmpty()) { const o = objects.get(d.id); if (o) box.setFromObject(mainPart(o)) }
    return [0, box.isEmpty() ? 0 : round1((box.min.y + box.max.y) / 2), 0]
  }

  // The mirror images share the original's geometry, so live edits show on every side.
  function syncMirror(id) {
    const o = objects.get(id), m = mirrors.get(id); if (!o || !m) return
    for (const copy of m.copies) o.children.forEach((c, i) => { if (c.isMesh && copy.children[i]?.isMesh) copy.children[i].geometry = c.geometry })
    invalidate()
  }

  function updateMirrors() {
    for (const [id, m] of mirrors) {
      const o = objects.get(id); if (!o) continue
      o.updateMatrixWorld()
      m.copies.forEach((c, i) => { c.matrix.copy(m.mats[i]).multiply(o.matrixWorld); c.visible = o.visible })
    }
  }

  // ---- the set (sets3d.js): geometry, lights, background, fog, and the room metal reflects
  let setBuilt = null, setKey = '', setEnv = null
  const metalEnv = () => setEnv || roomEnv
  function applySet() {
    const s = settings.set || setDefaults('none'), k = JSON.stringify(s)
    if (k === setKey) return
    setKey = k
    if (setBuilt) { scene.remove(setBuilt.group); setBuilt.group.traverse(o => { o.geometry?.dispose(); o.dispose?.() }) }
    const was = metalEnv()
    setBuilt = s.name === 'none' ? null : buildSet(s, { renderer })
    if (setBuilt) scene.add(setBuilt.group)
    setEnv?.dispose(); setEnv = setBuilt ? pmrem.fromScene(setBuilt.envRoom, 0.04, 1, 5000).texture : null   // (the room is metres across)
    // metal already in the scene reflects the new room
    world.traverse(o => { if (o.isMesh && o.material.envMap === was) { o.material.envMap = metalEnv(); o.material.needsUpdate = true } })
  }

  // ---- lighting presets
  function applyLighting() {
    invalidate()
    presetLights.clear()
    applySet()
    const onSet = !!setBuilt
    scene.background = onSet ? setBuilt.background : new THREE.Color(settings.background)
    scene.fog = onSet ? setBuilt.fog : null
    ground.visible = grid.visible = settings.ground && !onSet
    const add = l => { presetLights.add(l); if (l.target) presetLights.add(l.target); return l }
    const key = (color, intensity, pos, radius, cast = true) => {
      const l = add(new THREE.DirectionalLight(color, intensity))
      l.position.set(...pos); l.target.position.set(0, 80, 0)
      l.castShadow = cast; l.shadow.mapSize.set(2048, 2048); l.shadow.radius = radius; l.shadow.bias = -0.0004; l.shadow.normalBias = 1.2
      Object.assign(l.shadow.camera, { left: -220, right: 220, top: 260, bottom: -120, near: 1, far: 2500 })
      return l
    }
    const L = onSet || settings.lighting !== 'set' ? settings.lighting : 'studio'
    scene.environment = metalEnv()
    scene.environmentIntensity = L === 'set' ? 0.35 : L === 'studio' ? 0.45 : L === 'sun' ? 0.25 : L === 'runway' ? 0.15 : 0.8
    if (L === 'studio') { key(0xffffff, 1.1, [180, 320, 260], 8); key(0xffffff, 0.25, [-260, 160, 120], 1, false) }
    if (L === 'sun') {
      const a = settings.sunAngle * DEG, h = settings.sunHeight * DEG, r = 600
      key(0xfff1dc, 2.2, [Math.sin(a) * Math.cos(h) * r, Math.sin(h) * r + 80, Math.cos(a) * Math.cos(h) * r], 1)
    }
    if (L === 'runway') {
      for (const x of [-150, 150]) {
        const s = add(new THREE.SpotLight(0xffffff, 900000, 0, 22 * DEG, 0.5, 1.6))
        s.position.set(x, 420, 380); s.target.position.set(0, 90, 0)
        s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.radius = 4; s.shadow.bias = -0.0004; s.shadow.normalBias = 1.2
      }
      key(0xbcd4ff, 1.2, [0, 220, -400], 1, false)
    }
    if (L === 'flat') add(new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 0.9))
  }

  // ---- history and autosave
  const snapshot = () => JSON.stringify({ descs, settings })
  let commits = 0
  let previewing = null           // a piece panel's preview (put back before anything is kept or undone)
  function commit() {
    endPreviewDescs()
    invalidate()
    if (current !== null) undoStack.push(current)
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift()
    current = snapshot(); redoStack.length = 0
    // Relief maps that no snapshot refers to any more are dropped every so often.
    if (++commits % 20 === 0) keepOnly(referencedKeys([current, ...undoStack, ...redoStack].join('\n')))
    save(); refreshPanels()
  }
  function restore(text) {
    const data = JSON.parse(text)
    descs = data.descs || []; settings = { ...settings, ...(data.settings || {}) }
    rebuildAll(); refreshPanels(); renderOptions()
  }
  function undo() { endPreviewDescs(); if (!undoStack.length) return; redoStack.push(current); current = undoStack.pop(); restore(current); save() }
  function redo() { endPreviewDescs(); if (!redoStack.length) return; undoStack.push(current); current = redoStack.pop(); restore(current); save() }
  let saveTimer = 0
  function save() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, current) } catch (_) { ctx.say('3D autosave is full: big fabric images may not be kept after a reload.') }
      persist(referencedKeys(current))
    }, 400)
  }

  // ---- adding things
  function nameFor(base) {
    const taken = new Set(descs.map(d => d.name))
    let n = 1; while (taken.has(`${base} ${n}`)) n++
    return `${base} ${n}`
  }
  const neutral = () => ({ color: '#cfc9c0', finish: 'cotton', texture: null, texScale: 1 })

  function addDesc(desc) {
    // Everything already in the scene, so the new piece can stand beside it.
    const others = new THREE.Box3()
    for (const d of descs) if (solid(d) && shown(d)) others.expandByObject(objects.get(d.id))
    descs.push(desc)
    const o = build(desc); world.add(o); objects.set(desc.id, o)
    if (desc.type !== 'light' && desc.type !== 'camera') {
      o.updateMatrixWorld()
      const box = new THREE.Box3().setFromObject(o)
      o.position.x = others.isEmpty() ? controls.target.x : others.max.x + 15 - (box.min.x - o.position.x)
      o.position.z = controls.target.z
      o.position.y += -box.min.y   // sit on the ground
      desc.position = o.position.toArray().map(round1)
    }
    if (desc.mirror && desc.type !== 'light') rebuildOne(desc.id)
    select([desc.id])
    commit()
    return desc
  }

  function addPrimitive(type) {
    addDesc({ id: uid(), name: nameFor(PRIMITIVES[type]), type, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      material: neutral(), mirror: false, hidden: false, locked: false })
  }

  function addDressForm() {
    addDesc({ id: uid(), name: nameFor('Dress form'), type: 'dressform', params: { bust: 88, waist: 68, hip: 94, height: 65 },
      position: [controls.target.x, 0, controls.target.z], rotation: [0, 0, 0], scale: [1, 1, 1],
      material: { ...neutral(), color: '#e8e2d6' }, mirror: false, hidden: false, locked: false })
  }

  function addFromDrawing(mode) {
    const shape = ctx.pick2DShape()
    if (!shape) {
      ctx.say('Select a closed shape in 2D first (Move tool, V), then come back and choose From your drawing.')
      return
    }
    const label = { extrude: 'Extrude', inflate: 'Inflate', revolve: 'Revolve' }[mode]
    addDesc({ id: uid(), name: nameFor(label), type: mode,
      source: { uid: shape.uid, points: shape.points, scale: 10, depth: mode === 'inflate' ? 8 : 3 },
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: neutral(), mirror: false, hidden: false, locked: false })
    ctx.say(`${label}d your 2D shape. Change its depth and scale in Properties; Rebuild picks up later changes to the drawing.`)
  }

  // A piece made with the Draw tool (draw3d.js), already placed where it was drawn. Tubes and
  // panels take the current colour (cords, piping, patches); forms the neutral fabric. `list` is the
  // piece (or, from before 1.1.6, a piece and its mirrored copy); `liveMirror` is the first one's
  // mirror ({ x, y, z, at, frame }, see mirrorSpec). `replace`: pieces these take the place of, in the same step (the
  // lines an outline was drawn as). A piece that already has an id (lines brought back) keeps it.
  // `opts.select: false` (Ink): the new line isn't selected, so the sheet and the mirrors stay put.
  const DRAWN = { inflate: 'Inflate', extrude: 'Extrude', revolve: 'Revolve', panel: 'Panel', tube: 'Tube', ink: 'Ink' }
  function addDrawn(list, liveMirror, replace = [], opts = {}) {
    if (replace?.length) dropPieces(replace)
    for (const desc of list) {
      if (!desc.id) Object.assign(desc, { id: uid(), name: nameFor(DRAWN[desc.type]), mirror: false, hidden: false, locked: false,
        material: ['tube', 'ink'].includes(desc.type) ? { ...neutral(), color: ctx.getColor(), finish: 'satin' } : desc.type === 'panel' ? { ...neutral(), color: ctx.getColor() } : neutral() })
      descs.push(desc)
      const o = build(desc); world.add(o); objects.set(desc.id, o)
    }
    if (liveMirror) list[0].mirror = liveMirror === true ? true : JSON.parse(JSON.stringify(liveMirror))
    for (const d of list) if (d.mirror) rebuildOne(d.id)
    if (opts.select === false) refreshPanels(); else select(list.map(d => d.id))
    commit()
    return list
  }
  // Pieces taken out of the scene without a rebuild of everything (no commit: the caller's step does).
  function dropPieces(ids) {
    const gone = new Set(ids)
    for (const id of gone) {
      const o = objects.get(id); if (o) { o.parent?.remove(o); objects.delete(id) }
      dropMirrors(id)
      relief.forget(id)
    }
    for (const d of descs) if (d.type === 'folder') d.children = d.children.filter(c => !gone.has(c))
    descs = descs.filter(d => !gone.has(d.id))
    selected = selected.filter(id => !gone.has(id))
  }

  function addLoft() {
    const shapes = ctx.pick2DShapes()
    if (shapes.length < 2) { ctx.say('Select 2 to 5 closed shapes in 2D (Move tool, Shift-click), bottom section first, then Loft.'); return }
    addDesc({ id: uid(), name: nameFor('Loft'), type: 'loft', sections: shapes.slice(0, 5).map(s => s.points), scaleCm: 10, gap: 20,
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: neutral(), mirror: false, hidden: false, locked: false })
    ctx.say('Lofted your shapes, bottom to top in the order you selected them. Change the spacing in Properties.')
  }

  // ---- import (OBJ, GLB/glTF, STL): one mesh, stored in the scene so undo and autosave keep it
  function importPicker() {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = '.obj,.glb,.gltf,.stl'
    input.addEventListener('change', () => { if (input.files[0]) importFile(input.files[0]) })
    input.click()
  }
  async function importFile(file) {
    const ext = file.name.split('.').pop().toLowerCase()
    ctx.say(`Importing ${file.name}…`)
    try {
      let root
      if (ext === 'obj') root = new OBJLoader().parse(await file.text())
      else if (ext === 'stl') root = new THREE.Mesh(new STLLoader().parse(await file.arrayBuffer()))
      else if (ext === 'glb' || ext === 'gltf') root = (await new GLTFLoader().parseAsync(ext === 'glb' ? await file.arrayBuffer() : await file.text(), '')).scene
      else throw new Error('format')
      root.updateMatrixWorld(true)
      const pieces = []
      root.traverse(o => {
        if (!o.isMesh) return
        const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).clone().applyMatrix4(o.matrixWorld)
        pieces.push(g.attributes.position.array)
      })
      const total = pieces.reduce((n, a) => n + a.length, 0)
      if (!total) throw new Error('empty')
      const soup = new Float32Array(total)   // joined without spreading (big models have millions of numbers)
      let at = 0; for (const a of pieces) { soup.set(a, at); at += a.length }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(soup, 3))
      geo.computeBoundingBox()
      const size = geo.boundingBox.getSize(new THREE.Vector3()), centre = geo.boundingBox.getCenter(new THREE.Vector3())
      geo.translate(-centre.x, -geo.boundingBox.min.y, -centre.z)
      const big = Math.max(size.x, size.y, size.z)
      if (!(big > 0)) throw new Error('empty')
      let f = READ_UNITS[ext].find(u => big * u >= 0.2 && big * u <= 1000), read
      if (f === undefined) { f = 100 / big; read = 'scaled to 1 m: its size fits no unit' } else read = `read as ${UNIT_NAMES[f]}`
      geo.scale(f, f, f)
      const dims = [size.x, size.y, size.z].map(v => +(v * f).toFixed(v * f < 10 ? 1 : 0)).join(' × ')
      const { pos, idx } = mergeByPosition(geo)
      addDesc({ id: uid(), name: nameFor(file.name.replace(/\.[^.]+$/, '')), type: 'imported',
        mesh: { pos: b64(new Float32Array(pos)), idx: b64(new Uint32Array(idx)) },
        position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: neutral(), mirror: false, hidden: false, locked: false })
      ctx.say(`Imported ${file.name}: ${dims} cm (${read}), ${(pos.length / 3).toLocaleString()} points. Double-click it to sculpt or deform.`)
    } catch (err) {
      ctx.say(`${file.name} couldn't be read as an OBJ, GLB or STL model.`)
      console.error(err)
    }
  }

  // ---- export: OBJ, STL, USDZ, GLB, PNG
  // Relief maps as pictures: glTF and USDZ writers read pictures, not raw map data.
  function withPictureMaps(group) {
    group.traverse(o => {
      if (!o.isMesh || !o.material.normalMap?.isDataTexture) return
      const m = o.material.clone()
      m.normalMap = relief.canvasTexture(o.material.normalMap); m.map = relief.canvasTexture(o.material.map)
      o.material = m
    })
    return group
  }
  function exportGroup() {
    updateMirrors()
    const g = new THREE.Group()
    for (const d of descs) {
      if (!shown(d) || !solid(d)) continue
      const o = objects.get(d.id); o.updateMatrixWorld(true)
      const c = o.clone(); c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld); g.add(c)
      for (const m of mirrors.get(d.id)?.copies || []) { const mc = m.clone(); mc.matrixAutoUpdate = false; mc.matrix.copy(m.matrix); g.add(mc) }
    }
    g.updateMatrixWorld(true)
    return g
  }
  // The scene's pieces scaled from centimetres into a file's unit.
  function inUnits(g, scale) {
    const root = new THREE.Group(); root.scale.setScalar(scale); root.add(g); root.updateMatrixWorld(true)
    return root
  }
  async function exportFile(format) {
    if (!hasContent()) return null
    if (format === 'png') return { blob: await toPngBlob(), ext: 'png' }
    if (format === 'glb') return { blob: new Blob([await toGlb()], { type: 'model/gltf-binary' }), ext: 'glb', note: 'in metres.' }
    const g = inUnits(exportGroup(), FILE_UNITS[format]?.scale ?? 1)
    if (format === 'obj') {
      // With relief: the model, a material file and the colour and normal maps, zipped together.
      const reliefMeshes = []
      g.traverse(o => { if (o.isMesh && o.material.normalMap?.isDataTexture) { o.name = `relief_${reliefMeshes.length + 1}`; reliefMeshes.push(o) } })
      let text = new OBJExporter().parse(g)
      const note = 'in millimetres: choose mm when you import it into CLO3D or Marvelous Designer.'
      if (!reliefMeshes.length) return { blob: new Blob([text], { type: 'text/plain' }), ext: 'obj', note }
      for (const m of reliefMeshes) text = text.replace(new RegExp(`^o ${m.name}$`, 'm'), `o ${m.name}\nusemtl ${m.name}`)
      const mats = reliefMeshes.map(m => ({ name: m.name, color: relief.canvasOf(m.material.map), normal: relief.canvasOf(m.material.normalMap) }))
      return { blob: await objZip(text, mats), ext: 'zip', note }
    }
    if (format === 'stl') {
      const note = descs.some(d => d.relief && shown(d))
        ? 'in millimetres. Relief isn\'t in it: relief is painted on the surface, so an STL keeps the shape only (Bake to surface comes later).'
        : 'in millimetres, as slicers read it.'
      return { blob: new Blob([new STLExporter().parse(g, { binary: true })], { type: 'model/stl' }), ext: 'stl', note }
    }
    if (format === 'usdz') {
      // USDZ keeps each object's own transform; bake world matrices into plain clones.
      const flat = new THREE.Group()
      withPictureMaps(g).traverse(o => { if (o.isMesh) flat.add(new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material)) })
      return { blob: new Blob([await new USDZExporter().parseAsync(flat)], { type: 'model/vnd.usdz+zip' }), ext: 'usdz', note: 'in metres, at its real size in AR.' }
    }
    return null
  }

  // A small in-page question (the test page can't show browser dialogs).
  function ask(message, okLabel) {
    return new Promise(resolve => {
      const el = document.createElement('div')
      el.id = 'ask3d'; el.className = 'ask'; el.setAttribute('role', 'alertdialog')
      el.innerHTML = `<p></p><div class="ask-buttons"><button class="text" id="ask-cancel">Cancel</button><button class="primary" id="ask-ok"></button></div>`
      el.querySelector('p').textContent = message; el.querySelector('#ask-ok').textContent = okLabel
      const done = v => { el.remove(); resolve(v) }
      el.querySelector('#ask-ok').addEventListener('click', () => done(true))
      el.querySelector('#ask-cancel').addEventListener('click', () => done(false))
      wrap.appendChild(el); el.querySelector('#ask-ok').focus()
    })
  }

  // A camera where the view is now, looking where the view looks.
  function addCamera() {
    if (cameraTools.walking) cameraTools.stopWalk()
    const view = camera.isPerspectiveCamera ? camera : persp
    const q = view.quaternion.clone(), e = new THREE.Euler().setFromQuaternion(q)
    const d = addDesc({ id: uid(), name: nameFor('Camera'), type: 'camera', position: view.position.toArray().map(round1),
      rotation: [e.x, e.y, e.z].map(r => round1(r / DEG)), scale: [1, 1, 1], lens: 50, aspect: '9:16', blur: false, fstop: 2.8,
      focus: Math.round(view.position.distanceTo(controls.target)), shots: [], loop: false, effect: null, hidden: false, locked: false })
    ctx.say(`${d.name} keeps this view. Look through it (0) to frame the shot, ＋ Shot to keep views, or pick a Move in the strip below.`)
  }

  function addModel() {
    addDesc({ id: uid(), name: nameFor('Model'), type: 'model', params: { height: 175, bust: 88, waist: 70, hip: 95, inseam: 80, shoulder: 40, arm: 60 },
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: { ...neutral(), color: '#e8e2d6' }, mirror: false, hidden: false, locked: false })
    ctx.say('A full-body model: set its measurements in Properties. It stands still; garments don\'t drape onto it.')
  }

  // Stands a scan or a model on the floor at the middle of the set, facing the front (+z).
  function placeOnSet(d) {
    const o = objects.get(d.id)
    d.rotation = [0, 0, 0]; d.position = [0, 0, 0]
    o.rotation.set(0, 0, 0); o.position.set(0, 0, 0); o.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(o)
    d.position = [0, round1(-box.min.y), 0]; o.position.y = -box.min.y
    commit(); refreshPanels(); frame()
    ctx.say(`${d.name} stands at the middle of the set, facing the front.`)
  }

  function addLight(kind) {
    addDesc({ id: uid(), name: nameFor({ sun: 'Sun', spot: 'Spot', point: 'Point light' }[kind]), type: 'light', kind,
      color: '#ffffff', intensity: kind === 'sun' ? 1.5 : 1, castShadow: true, softness: 4, angle: 30, penumbra: 0.4,
      position: [120, 260, 180], rotation: [0, 0, 0], scale: [1, 1, 1], hidden: false, locked: false })
  }

  // ---- selection
  const highlight = createHighlighter({
    group: outlines, color: ACCENT, objectOf: id => objects.get(id),
    boxed: id => { const d = descs.find(x => x.id === id); return !d || ['light', 'camera', 'plane'].includes(d.type) },
    size: () => [wrap.clientWidth, wrap.clientHeight],
  })
  function refreshSelection() {
    invalidate()
    if (edit?.active) { highlight.select([]); highlight.hover([]); gizmo.detach(); refreshPanels(); return }
    highlight.select(selected)
    const one = selected.length === 1 ? objects.get(selected[0]) : null
    const d = one ? descs.find(x => x.id === selected[0]) : null
    if (one && ['move', 'rotate', 'scale'].includes(tool) && !d?.locked) {
      gizmo.attach(one); gizmo.setMode({ move: 'translate', rotate: 'rotate', scale: 'scale' }[tool])
    } else gizmo.detach()
    refreshPanels()
    cameraTools.refresh()
  }
  function select(ids) { selected = ids; refreshSelection() }

  function afterGizmo() {
    for (const id of selected) {
      const o = objects.get(id), d = descs.find(x => x.id === id); if (!o || !d) continue
      d.position = o.position.toArray().map(round1)
      d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => round1(r / DEG))
      d.scale = o.scale.toArray().map(v => Math.round(v * 1000) / 1000)
    }
    commit()
  }

  // Click to select (a click, not a drag; never while using the gizmo).
  const raycaster = new THREE.Raycaster()
  let downAt = null
  canvas.addEventListener('pointerdown', ev => {
    downAt = ev.button === 0 && !gizmo.dragging && gizmo.axis === null && !edit?.active ? { x: ev.clientX, y: ev.clientY } : null
  })
  // Double-click an object to shape it (Edit mode); inside Edit mode the editor decides.
  function doubleClick(ev) {
    if (edit.dblclick(ev)) return
    if (['orbit', 'pan', 'dolly'].includes(tool)) return
    const id = pickAt(ev)
    if (id && descs.find(d => d.id === id)?.type === 'camera') cameraTools.look(id)
    else if (id) edit.enter(id)
  }
  // Touch: a double tap is the double-click (not every touch browser sends one); two fingers
  // tapped undo, three redo.
  let lastTap = null, tapDone = 0, taps = null
  const fingers = new Map()
  canvas.addEventListener('dblclick', ev => { if (performance.now() - tapDone > 600) doubleClick(ev) })
  canvas.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'touch') return
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
    taps = { n: Math.max(fingers.size, taps?.n || 0), t: taps?.t ?? performance.now(), moved: !!taps?.moved }
  })
  canvas.addEventListener('pointermove', ev => {
    const f = fingers.get(ev.pointerId)
    if (f && taps && Math.hypot(ev.clientX - f.x, ev.clientY - f.y) > 10) taps.moved = true
  })
  const fingerUp = ev => {
    if (!fingers.delete(ev.pointerId) || fingers.size) return
    const t = taps; taps = null
    const quick = t && !t.moved && performance.now() - t.t < 350
    if (quick && t.n >= 2) { t.n === 2 ? undo() : redo(); ctx.say(t.n === 2 ? 'Undone.' : 'Redone.'); lastTap = null; return }
    if (!quick || t.n !== 1 || ev.type === 'pointercancel') { lastTap = null; return }
    const now = performance.now()
    if (lastTap && now - lastTap.t < 350 && Math.hypot(ev.clientX - lastTap.x, ev.clientY - lastTap.y) < 30) { lastTap = null; tapDone = now; doubleClick(ev) }
    else lastTap = { t: now, x: ev.clientX, y: ev.clientY }
  }
  canvas.addEventListener('pointerup', fingerUp); canvas.addEventListener('pointercancel', fingerUp)
  function pickAt(ev) {
    const r = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1), camera)
    let id = null, first = Infinity
    for (const h of raycaster.intersectObjects([...objects.values()], true)) {
      let o = h.object; while (o && !o.userData.id) o = o.parent
      const d = o && descs.find(x => x.id === o.userData.id)
      if (d && !d.locked && o.visible && d.type !== 'light') { id = d.id; first = h.distance; break }
    }
    return lineNear(ev, first) || id      // (a line just in front of a piece is what was meant)
  }
  // A right-click (no drag) on a piece opens its Alt+Q panel; a right-drag still turns the view.
  let rightAt = null
  canvas.addEventListener('pointerdown', ev => {
    rightAt = ev.button === 2 && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey ? { x: ev.clientX, y: ev.clientY } : null
  })
  canvas.addEventListener('pointerup', ev => {
    const r = rightAt; rightAt = null
    if (!r || ev.button !== 2 || edit?.active || Math.hypot(ev.clientX - r.x, ev.clientY - r.y) > 4) return
    if (pickAt(ev)) ctx.openPanelAt?.(ev.clientX, ev.clientY, 'right')
  })
  canvas.addEventListener('pointerup', ev => {
    if (edit?.active || !downAt || !['select', 'move', 'rotate', 'scale'].includes(tool) || spaceHeld) return
    if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 4) return
    clickSelect(ev)
  })
  // A drawn line (tube or ink) is a thin target: a click this near one (6 px; a pen or finger 14)
  // picks it, unless something solid is in front of it there.
  const isLine = d => d.type === 'tube' || d.type === 'ink'
  function lineNear(ev, first) {
    const r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top
    const ray = raycaster.ray, w = new THREE.Vector3(), v = new THREE.Vector3()
    let best = null, bd = ev.pointerType === 'mouse' ? 6 : 14
    for (const d of descs) {
      if (!isLine(d) || d.locked || !shown(d)) continue
      const o = objects.get(d.id); if (!o?.visible) continue
      o.updateMatrixWorld()
      let prev = null
      for (const q of d.tube.pts) {
        w.set(...q).applyMatrix4(o.matrixWorld); v.copy(w).project(camera)
        const cur = { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, depth: w.clone().sub(ray.origin).dot(ray.direction) }
        if (prev) {
          const dx = cur.x - prev.x, dy = cur.y - prev.y, t = Math.max(0, Math.min(1, ((x - prev.x) * dx + (y - prev.y) * dy) / (dx * dx + dy * dy || 1)))
          const dist = Math.hypot(prev.x + dx * t - x, prev.y + dy * t - y), depth = prev.depth + (cur.depth - prev.depth) * t
          if (dist < bd && depth <= first + Math.max(...d.tube.r) + 0.5) { bd = dist; best = d.id }
        }
        prev = cur
      }
    }
    return best
  }
  // The piece a click at ev would take: the nearest under the pointer, or a line just beside it.
  function pieceAt(ev) {
    const r = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1), camera)
    const hits = raycaster.intersectObjects([...objects.values()], true)
    let id = null, first = Infinity
    for (const h of hits) {
      let o = h.object; while (o && !o.userData.id) o = o.parent
      const d = o && descs.find(x => x.id === o.userData.id)
      if (d && !d.locked && o.visible) { id = d.id; first = h.distance; break }
    }
    return lineNear(ev, first) || id
  }

  // For Ink: the drawn line nearest a point on the canvas (x, y in canvas pixels), within `near`
  // px and not behind something solid there: { id, w }, w the point on the line in the scene. A
  // line's mirror images count (w is then on the image). `ink`: ink lines only (the eraser).
  function lineAt(x, y, { near = 12, ink = false } = {}) {
    const r = canvas.getBoundingClientRect(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
    raycaster.setFromCamera(new THREE.Vector2(x / r.width * 2 - 1, -y / r.height * 2 + 1), camera)
    const ray = raycaster.ray.clone()
    updateMirrors()
    let best = null, bd = near
    for (const d of descs) {
      if (!(ink ? d.type === 'ink' : isLine(d)) || !shown(d)) continue
      const o = objects.get(d.id); if (!o?.visible) continue
      o.updateMatrixWorld()
      const mats = [o.matrixWorld, ...(mirrors.get(d.id)?.copies || []).map(c => { c.updateMatrixWorld(true); return c.matrixWorld })]
      for (const M of mats) {
        let prev = null, mine = null, md = near       // this line's (or image's) nearest point on screen
        for (const q of d.tube.pts) {
          b.set(...q).applyMatrix4(M); v.copy(b).project(camera)
          const cur = { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, w: b.clone(), front: v.z < 1 }
          if (prev && prev.front && cur.front) {
            const dx = cur.x - prev.x, dy = cur.y - prev.y, t = Math.max(0, Math.min(1, ((x - prev.x) * dx + (y - prev.y) * dy) / (dx * dx + dy * dy || 1)))
            const dist = Math.hypot(prev.x + dx * t - x, prev.y + dy * t - y)
            if (dist < md) { md = dist; mine = { id: d.id, w: a.copy(prev.w).lerp(cur.w, t).clone(), r: Math.max(...d.tube.r) } }
          } else if (!prev && cur.front && d.tube.pts.length === 1) {
            const dist = Math.hypot(cur.x - x, cur.y - y); if (dist < md) { md = dist; mine = { id: d.id, w: cur.w, r: d.tube.r[0] } }
          }
          prev = cur
        }
        if (!mine) continue
        mine.depth = mine.w.clone().sub(ray.origin).dot(ray.direction)
        // the nearest line on screen; where two lines all but overlap (within 4 px), the one in front
        if (!best || md < bd - 4 || (md < bd + 4 && mine.depth < best.depth - 1)) { bd = md; best = mine }
      }
    }
    if (!best) return null
    // hidden behind a piece? (the first solid surface under the point, lines aside)
    const depth = best.depth
    for (const h of raycaster.intersectObjects([...objects.values()].filter(o => o.visible), true)) {
      let o = h.object; while (o && !o.userData.id) o = o.parent
      const d = o && descs.find(x => x.id === o.userData.id)
      if (!d || isLine(d) || !h.object.visible) continue
      if (h.distance < depth - best.r - 1) return null
      break
    }
    return { id: best.id, w: best.w }
  }
  // Pieces taken out in one step (Ink's eraser).
  function removePieces(ids) {
    if (!ids.length) return
    dropPieces(ids)
    refreshSelection(); refreshPanels(); invalidate()
    commit()
  }

  // ---- mirror planes: a faint square in each axis's colour (X red, Y green, Z blue) wherever
  // symmetry is at work: in Edit mode (Points, Sculpt, Relief: through the piece, in its own
  // directions), with Draw (through the selected piece, or the middle of the scene), and on a
  // selected piece that has Mirror on.
  const planeParts = {}
  for (const a of ['x', 'y', 'z']) {
    const g = new THREE.Group(), col = new THREE.Color(SYM_COLORS[a]), geo = new THREE.PlaneGeometry(1, 1)
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })))
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.55 })))
    const c = document.createElement('canvas'); c.width = c.height = 64
    const x2 = c.getContext('2d'); x2.fillStyle = SYM_COLORS[a]; x2.font = '700 44px system-ui, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(a.toUpperCase(), 32, 34)
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }))
    g.add(label)
    const holder = new THREE.Group(); holder.add(g); holder.matrixAutoUpdate = false; holder.visible = false
    symPlanes.add(holder); planeParts[a] = { holder, g, label }
  }
  // { sym, frame (Matrix4: the planes cross at its origin, along its axes), size (Vector3, in its units) } or null
  function symPlaneSpec() {
    if (!visible || cameraTools.looking) return null
    if (edit?.active) {
      if (!['points', 'sculpt', 'relief'].includes(edit.tab)) return null
      const m = objects.get(edit.id)?.children.find(c => c.isMesh); if (!m) return null
      m.geometry.computeBoundingBox()
      const bb = m.geometry.boundingBox, half = new THREE.Vector3(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.y, bb.max.y), Math.max(-bb.min.z, bb.max.z))
      return { sym: edit.state.sym, frame: m.matrixWorld.clone(), size: half.multiplyScalar(2.3) }
    }
    if (tool === 'draw') {
      const f = drawFrame(), one = selected.length === 1 && objects.get(selected[0])
      const size = one ? new THREE.Box3().setFromObject(one).getSize(new THREE.Vector3()).multiplyScalar(1.3).max(new THREE.Vector3(30, 30, 30)) : new THREE.Vector3(140, 140, 140)
      return { sym: draw.options.kind === 'ink' ? draw.options.inkSym : draw.options.sym, frame: new THREE.Matrix4().compose(f.at, f.q, new THREE.Vector3(1, 1, 1)), size }
    }
    if (selected.length === 1) {
      const d = descs.find(x => x.id === selected[0]), spec = d && mirrorSpec(d), o = objects.get(selected[0])
      if (!spec || !o) return null
      const F = frameOf(spec), Fi = F.clone().invert(), box = new THREE.Box3().setFromObject(o), half = new THREE.Vector3(20, 20, 20)
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const q = new THREE.Vector3(x, y, z).applyMatrix4(Fi); half.max(new THREE.Vector3(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)))
      }
      return { sym: spec, frame: F, size: half.multiplyScalar(2.3) }
    }
    return null
  }
  const PLANE_TURN = { x: new THREE.Euler(0, Math.PI / 2, 0), y: new THREE.Euler(-Math.PI / 2, 0, 0), z: new THREE.Euler(0, 0, 0) }
  function refreshSymPlanes() {
    const spec = symPlaneSpec()
    for (const a of ['x', 'y', 'z']) {
      const { holder, g, label } = planeParts[a]
      holder.visible = !!(spec && spec.sym[a])
      if (!holder.visible) continue
      const w = a === 'x' ? spec.size.z : spec.size.x, h = a === 'y' ? spec.size.z : spec.size.y
      holder.matrix.copy(spec.frame); holder.matrixWorldNeedsUpdate = true
      g.rotation.copy(PLANE_TURN[a]); g.children[0].scale.set(w, h, 1); g.children[1].scale.set(w, h, 1)
      label.position.set(w / 2 + 3, h / 2 + 3, 0)
      const k = Math.max(4, Math.min(w, h) * 0.06); label.scale.set(k, k, 1)
    }
  }

  // ---- highlighting: the piece under the pointer shows a faint outline (Select, Move, Rotate,
  // Scale; a mouse or a pen held above the screen). With Select, a drag that starts on empty
  // space draws a box: the pieces it touches light up, and letting go selects them (Shift adds).
  const hoverable = () => visible && ['select', 'move', 'rotate', 'scale'].includes(tool) && !edit.active &&
    !spaceHeld && !zoomHold && !cameraTools.looking && !gizmo.dragging && gizmo.axis === null
  const setHover = ids => { if (highlight.hover(ids)) invalidate() }
  let hoverEv = null, hoverRaf = 0
  canvas.addEventListener('pointermove', ev => {
    if (marquee) return
    if (ev.buttons || ev.pointerType === 'touch' || !hoverable()) { setHover([]); return }
    hoverEv = ev
    hoverRaf ||= requestAnimationFrame(() => { hoverRaf = 0; if (hoverEv && hoverable() && !marquee) setHover([pieceAt(hoverEv)]) })
  })
  canvas.addEventListener('pointerleave', () => { hoverEv = null; if (!marquee) setHover([]) })

  let marquee = null
  const local = ev => { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
  canvas.addEventListener('pointerdown', ev => {
    if (!visible || tool !== 'select' || edit.active || spaceHeld || zoomHold || cameraTools.looking) return
    if (ev.button !== 0 || ev.pointerType === 'touch' || pieceAt(ev)) return
    const p = local(ev)
    marquee = { id: ev.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, shift: ev.shiftKey, el: null }
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* synthetic events */ }
  })
  canvas.addEventListener('pointermove', ev => {
    if (!marquee || ev.pointerId !== marquee.id) return
    const p = local(ev); marquee.x1 = p.x; marquee.y1 = p.y
    if (!marquee.el && Math.hypot(p.x - marquee.x0, p.y - marquee.y0) < 5) return
    if (!marquee.el) { marquee.el = document.createElement('div'); marquee.el.id = 'marquee3d'; wrap.appendChild(marquee.el) }
    const rc = marqueeRect()
    Object.assign(marquee.el.style, { left: `${rc.x0}px`, top: `${rc.y0}px`, width: `${rc.x1 - rc.x0}px`, height: `${rc.y1 - rc.y0}px` })
    setHover(piecesIn(rc))
  })
  const marqueeEnd = ev => {
    if (!marquee || ev.pointerId !== marquee.id) return
    const m = marquee; marquee = null
    if (!m.el) return
    m.el.remove()
    setHover([])
    if (ev.type === 'pointercancel') return
    const ids = piecesIn(marqueeRect(m))
    select(m.shift ? [...new Set([...selected, ...ids])] : ids)
    ctx.say(ids.length ? `Selected ${ids.length} piece${ids.length === 1 ? '' : 's'}.` : 'Nothing inside the box.')
  }
  canvas.addEventListener('pointerup', marqueeEnd); canvas.addEventListener('pointercancel', marqueeEnd)
  function marqueeRect(m = marquee) {
    return { x0: Math.min(m.x0, m.x1), y0: Math.min(m.y0, m.y1), x1: Math.max(m.x0, m.x1), y1: Math.max(m.y0, m.y1) }
  }
  // The pieces a box on the screen touches: one of their points inside it, or the piece under its middle.
  function piecesIn(rc) {
    const W = canvas.clientWidth, H = canvas.clientHeight, v = new THREE.Vector3(), out = []
    const inside = (x, y) => x >= rc.x0 && x <= rc.x1 && y >= rc.y0 && y <= rc.y1
    const r = canvas.getBoundingClientRect()
    const middle = pieceAt({ clientX: r.left + (rc.x0 + rc.x1) / 2, clientY: r.top + (rc.y0 + rc.y1) / 2, pointerType: 'mouse' })
    for (const d of descs) {
      if (!solid(d) || !shown(d) || d.locked) continue
      const o = objects.get(d.id); if (!o?.visible) continue
      let hit = d.id === middle
      if (!hit) {
        o.updateMatrixWorld()
        o.traverse(m => {
          if (hit || !m.isMesh || !m.geometry?.attributes?.position) return
          const pos = m.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 4000))
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(camera)
            if (v.z < -1 || v.z > 1) continue
            if (inside((v.x + 1) / 2 * W, (1 - v.y) / 2 * H)) { hit = true; break }
          }
        })
      }
      if (hit) out.push(d.id)
    }
    return out
  }

  // A click on a piece selects it (Shift adds or takes away); on nothing, selects nothing.
  // Returns the selection. (The Draw tool calls this for a click or tap that doesn't draw.)
  function clickSelect(ev) {
    const id = pieceAt(ev)
    if (!id) select([])
    else if (ev.shiftKey) select(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id])
    else select([id])
    return selected
  }

  // ---- navigation
  const MOUSE_FOR = { orbit: THREE.MOUSE.ROTATE, pan: THREE.MOUSE.PAN, dolly: THREE.MOUSE.DOLLY }
  function refreshNavigation() {
    controls.mouseButtons.LEFT = spaceHeld ? THREE.MOUSE.PAN : MOUSE_FOR[tool] ?? null
    controls.enableRotate = viewName === 'persp'
    canvas.style.cursor = spaceHeld || tool === 'pan' ? 'grab' : tool === 'orbit' ? 'move' : tool === 'dolly' ? 'ns-resize' : tool === 'draw' ? 'crosshair' : 'default'
  }

  // Scroll pans, pinch (Ctrl+wheel) zooms; caught before OrbitControls sees it.
  wrap.addEventListener('wheel', ev => {
    if (!visible) return
    ev.preventDefault(); ev.stopPropagation()
    if (ev.ctrlKey || ev.metaKey) {
      const k = Math.exp(ev.deltaY * 0.01)
      if (camera.isOrthographicCamera) { camera.zoom = Math.min(50, Math.max(0.05, camera.zoom / k)); camera.updateProjectionMatrix() }
      else camera.position.sub(controls.target).multiplyScalar(Math.min(20, Math.max(0.05, k))).add(controls.target)
    } else {
      const dist = camera.isOrthographicCamera ? 200 / camera.zoom : camera.position.distanceTo(controls.target)
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1)
      const move = right.multiplyScalar(ev.deltaX * dist * 0.0015).add(up.multiplyScalar(-ev.deltaY * dist * 0.0015))
      camera.position.add(move); controls.target.add(move)
    }
    controls.update(); invalidate(); cameraTools.viewMoved()
  }, { passive: false, capture: true })

  // Zoom by clicking: hold Z with any tool and click to zoom in (Alt-click out), or drag up
  // (closer) or down (further). The Zoom tool (a tap on Z) does the same without holding Z.
  // Moving the mouse alone never zooms.
  let zoomHold = null, zoomDrag = null
  const zoomClicks = () => zoomHold || (tool === 'dolly' && !spaceHeld)
  function zoomBy(k, from) {       // k > 1: further away
    if (camera.isOrthographicCamera) { camera.zoom = Math.min(50, Math.max(0.05, from.zoom / k)); camera.updateProjectionMatrix() }
    else camera.position.copy(controls.target).add(from.offset.clone().multiplyScalar(Math.min(20, Math.max(0.02, k))))
    controls.update(); invalidate(); cameraTools.viewMoved?.()
  }
  canvas.addEventListener('pointerdown', ev => {
    if (!visible || !zoomClicks() || ev.button !== 0 || !ev.isPrimary || edit?.active) return
    ev.preventDefault(); ev.stopImmediatePropagation()
    try { canvas.setPointerCapture(ev.pointerId) } catch (_) { /* synthetic events */ }
    zoomDrag = { id: ev.pointerId, y: ev.clientY, moved: false, out: ev.altKey, zoom: camera.zoom, offset: camera.position.clone().sub(controls.target) }
    if (zoomHold) zoomHold.used = true
  }, { capture: true })
  canvas.addEventListener('pointermove', ev => {
    if (!zoomDrag || ev.pointerId !== zoomDrag.id) return
    ev.stopImmediatePropagation()
    const dy = ev.clientY - zoomDrag.y
    if (Math.abs(dy) > 3) zoomDrag.moved = true
    if (zoomDrag.moved) zoomBy(2 ** (dy / 150), zoomDrag)
  }, { capture: true })
  const zoomUp = ev => {
    if (!zoomDrag || ev.pointerId !== zoomDrag.id) return
    ev.stopImmediatePropagation()
    const z = zoomDrag; zoomDrag = null
    if (!z.moved && ev.type === 'pointerup') zoomBy(z.out ? 1.5 : 1 / 1.5, z)     // a click: a step in (Alt: out)
  }
  canvas.addEventListener('pointerup', zoomUp, { capture: true })
  canvas.addEventListener('pointercancel', zoomUp, { capture: true })
  function zoomHoldStart() {
    zoomHold = { used: false }
    controls.enabled = false
    canvas.style.cursor = 'zoom-in'
  }
  function zoomHoldEnd() {
    const z = zoomHold; if (!z) return
    zoomHold = null; controls.enabled = true; refreshNavigation()
    if (!z.used) setTool('dolly')
  }
  addEventListener('blur', () => { if (zoomHold) { zoomHold.used = true; zoomHoldEnd() } })

  function setView(name) {
    if (cameraTools.looking) cameraTools.unlook()
    if (cameraTools.walking) { cameraTools.stopWalk(); tool = 'select' }
    viewName = name
    if (name === 'persp') camera = persp
    else {
      camera = ortho
      const t = controls.target, d = 1000
      const dir = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0] }[name]
      ortho.position.set(t.x + dir[0] * d, t.y + dir[1] * d, t.z + dir[2] * d)
      ortho.up.set(0, name === 'top' ? 0 : 1, name === 'top' ? -1 : 0)
      ortho.lookAt(t)
    }
    controls.object = camera; gizmo.camera = camera
    resize(); controls.update(); refreshNavigation(); refreshStatus(); renderOptions(); invalidate()
  }

  function frame() {
    const targets = selected.length ? selected.map(id => objects.get(id)).filter(Boolean) : [...objects.values()].filter(o => o.visible)
    if (!targets.length) return
    const box = new THREE.Box3(); for (const o of targets) box.expandByObject(o)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const dir = camera.position.clone().sub(controls.target).normalize()
    controls.target.copy(sphere.center)
    if (camera.isPerspectiveCamera) camera.position.copy(sphere.center).add(dir.multiplyScalar(sphere.radius / Math.sin(camera.fov * DEG / 2) * 1.15))
    else { camera.position.copy(sphere.center).add(dir.multiplyScalar(1000)); camera.zoom = 100 / (sphere.radius * 1.15); camera.updateProjectionMatrix() }
    controls.update(); invalidate()
  }

  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    persp.aspect = w / h; persp.updateProjectionMatrix()
    const half = 200
    Object.assign(ortho, { left: -half * w / h, right: half * w / h, top: half, bottom: -half })
    ortho.updateProjectionMatrix()
    placeFrame(); cameraTools?.fitView(); invalidate()
  }

  // A matching frame when the 2D sheet has a scope, so Send to 2D lines up with it.
  function frameRect() {
    const aspect = ctx.scopeAspect()
    const w = wrap.clientWidth, h = wrap.clientHeight
    if (!aspect) return { x: 0, y: 0, w, h }
    let fw = w * 0.92, fh = fw / aspect
    if (fh > h * 0.92) { fh = h * 0.92; fw = fh * aspect }
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh }
  }
  function placeFrame() {
    const el = $('frame3d'), aspect = ctx.scopeAspect()
    el.hidden = !visible || !aspect
    if (el.hidden) return
    const r = frameRect()
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })
  }

  let busy = false   // recording a video: the loop leaves the canvas alone
  function loop() {
    if (!visible) return
    requestAnimationFrame(loop)
    if (busy) return
    const moving = controls.enabled && controls.update()   // true while the camera eases to a stop
    if (!dirty && !moving && !gizmo.dragging) return
    dirty = false
    edit?.beforeRender()
    updateMirrors()
    highlight.sync()
    refreshSymPlanes()
    helpers.visible = outlines.visible = !cameraTools.looking    // (through a camera, its own outline would cross the view)
    if (!cameraTools.renderView()) renderer.render(scene, camera)
  }

  // ---- render, copy, send
  async function renderPng(scale = 2) {
    const showHelpers = [gizmoHelper.visible, helpers.visible, grid.visible, outlines.visible, symPlanes.visible]
    gizmoHelper.visible = helpers.visible = outlines.visible = symPlanes.visible = false; grid.visible = false
    const ratio = renderer.getPixelRatio()
    renderer.setPixelRatio(scale)
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false)
    updateMirrors(); renderer.render(scene, camera)
    const r = frameRect()
    const out = document.createElement('canvas')
    out.width = Math.round(r.w * scale); out.height = Math.round(r.h * scale)
    out.getContext('2d').drawImage(canvas, r.x * scale, r.y * scale, r.w * scale, r.h * scale, 0, 0, out.width, out.height)
    renderer.setPixelRatio(ratio); renderer.setSize(wrap.clientWidth, wrap.clientHeight, false)
    ;[gizmoHelper.visible, helpers.visible, grid.visible, outlines.visible, symPlanes.visible] = showHelpers
    invalidate()
    return out
  }
  const toPngBlob = () => renderPng().then(c => new Promise(r => c.toBlob(r, 'image/png')))
  async function toSvg() {
    const c = await renderPng()
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${c.width / 2}" height="${c.height / 2}" viewBox="0 0 ${c.width / 2} ${c.height / 2}">` +
      `<image width="${c.width / 2}" height="${c.height / 2}" xlink:href="${c.toDataURL('image/png')}"/></svg>`
  }
  async function toGlb() {
    if (!hasContent()) return null
    // Each object at its place in the world (objects in folders included), mirrors too, in metres.
    const m = FILE_UNITS.glb.scale
    const parts = withPictureMaps(exportGroup()).children.map(c => {
      c.matrixAutoUpdate = true; c.matrix.decompose(c.position, c.quaternion, c.scale)
      c.position.multiplyScalar(m); c.scale.multiplyScalar(m)
      return c
    })
    return new GLTFExporter().parseAsync(parts, { binary: true })
  }
  const hasContent = () => descs.some(d => solid(d) && shown(d))

  // ---- UI: tools, options, panels
  function renderTools() {
    const strip = $('tools'); strip.innerHTML = ''
    TOOLS.forEach((t, i) => {
      if (i === 1 || i === 4 || i === 5) strip.insertAdjacentHTML('beforeend', '<span class="divider"></span>')
      const b = document.createElement('button')
      b.id = `tool3d-${t.id}`
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t.id]}</svg>`
      b.title = t.key ? `${t.name} (${t.key.toUpperCase()})` : `${t.name} (hold Space)`
      b.setAttribute('aria-label', t.name); b.setAttribute('aria-pressed', String(tool === t.id))
      b.addEventListener('click', () => setTool(t.id))
      strip.appendChild(b)
    })
    const chip = document.createElement('button')
    chip.className = 'chip'; chip.title = 'Colour of the selected object'
    chip.style.background = ctx.getColor()
    chip.addEventListener('click', () => $('colorInput')?.click())
    strip.appendChild(chip)
  }

  function setTool(id) {
    if (tool === 'walk' && id !== 'walk') cameraTools.stopWalk()
    if (tool === 'draw' && id !== 'draw') draw.stop()
    tool = id
    if (id === 'walk' && !cameraTools.walking) { if (viewName !== 'persp') setView('persp'); cameraTools.startWalk() }
    refreshNavigation(); refreshSelection(); renderTools(); renderOptions()
  }

  let menuOpen = false
  function renderOptions() {
    const bar = $('options'); bar.innerHTML = ''
    if (edit?.active) { edit.renderOptions(bar); return }
    const add = html => { bar.insertAdjacentHTML('beforeend', html); return bar.lastElementChild }
    const t = TOOLS.find(x => x.id === tool)
    add(`<span class="toolname">${t.name}</span>`)
    const addBtn = add('<button id="add3d" class="text" title="Add an object or light (Shift+A)">＋ Add</button>')
    addBtn.addEventListener('click', () => toggleMenu())
    add('<span class="sep"></span>')
    const views = add('<div class="seg" role="group" aria-label="View"></div>')
    for (const [k, label] of Object.entries(VIEWS)) {
      const b = document.createElement('button')
      b.textContent = label; b.id = `view-${k}`; b.setAttribute('aria-pressed', String(viewName === k))
      b.addEventListener('click', () => setView(k)); views.appendChild(b)
    }
    add('<button id="frame3dBtn" class="text" title="Frame the selection, or everything (F)">Frame</button>').addEventListener('click', frame)
    add('<span class="sep"></span>')
    add('<button id="sendTo2d" class="text" title="Render this view onto a new layer in 2D, to draw over">Send to 2D</button>').addEventListener('click', sendTo2D)
    add('<span class="sep"></span>')
    if (tool === 'draw') { draw.renderOptions(add); add('<span class="sep"></span>') }
    add(`<span class="hint">${t.hint}</span>`)
    if (menuOpen) renderMenu()
    ctx.panelsChanged?.()
  }

  function toggleMenu(force) {
    menuOpen = force ?? !menuOpen
    $('menu3d')?.remove()
    if (menuOpen) renderMenu()
  }
  function renderMenu() {
    $('menu3d')?.remove()
    const btn = $('add3d'); if (!btn) return
    const r = btn.getBoundingClientRect()
    const menu = document.createElement('div')
    menu.id = 'menu3d'; menu.className = 'menu'; menu.setAttribute('role', 'menu')
    Object.assign(menu.style, { left: `${r.left}px`, top: `${r.bottom + 4}px` })
    requestAnimationFrame(() => {   // near the bottom of the window (the Lite layout's options bar), open upward
      const m = menu.getBoundingClientRect()
      if (m.bottom > innerHeight - 8) menu.style.top = `${Math.max(8, r.top - m.height - 4)}px`
    })
    const item = (label, fn, id) => {
      const b = document.createElement('button'); b.textContent = label; b.setAttribute('role', 'menuitem')
      if (id) b.id = id
      b.addEventListener('click', () => { toggleMenu(false); fn() }); menu.appendChild(b)
    }
    const heading = text => menu.insertAdjacentHTML('beforeend', `<span class="menuhead">${text}</span>`)
    heading('Shapes')
    for (const [k, label] of Object.entries(PRIMITIVES)) item(label, () => addPrimitive(k), `add-${k}`)
    heading('Body')
    item('Dress form', addDressForm, 'add-dressform')
    item('Model (your measurements, full body)', addModel, 'add-model')
    heading('From your drawing (selected 2D shape)')
    item('Extrude: flat panel with thickness', () => addFromDrawing('extrude'), 'add-extrude')
    item('Inflate: puffy padded form', () => addFromDrawing('inflate'), 'add-inflate')
    item('Revolve: spin into a round form', () => addFromDrawing('revolve'), 'add-revolve')
    item('Loft: skin 2–5 selected shapes, stacked', addLoft, 'add-loft')
    heading('From a file')
    item('Import OBJ, GLB or STL…', () => importPicker(), 'add-import')
    heading('Lights and camera')
    item('Sun', () => addLight('sun'), 'add-sun'); item('Spot', () => addLight('spot'), 'add-spot'); item('Point', () => addLight('point'), 'add-point')
    item('Camera (from this view)', addCamera, 'add-camera')
    document.body.appendChild(menu)
  }
  document.addEventListener('pointerdown', ev => {
    if (menuOpen && !ev.target.closest('#menu3d') && !ev.target.closest('#add3d')) toggleMenu(false)
  })

  const eyeIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8S4 3 8 3s6.5 5 6.5 5S12 13 8 13 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>'
  const lockIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor"/><path d="M5 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'

  function refreshPanels() {
    if (!visible) return
    renderOutliner(); renderProperties(); refreshStatus()
    ctx.panelsChanged?.()
  }

  // Folders hold objects: drag an object onto a folder to put it in, onto anything else to take it out.
  let dragId = null
  function renderOutliner() {
    const list = $('outliner'); list.innerHTML = ''
    if (!descs.length) list.innerHTML = '<li class="empty">Nothing yet. Add a shape, a dress form, or a form from your drawing.</li>'
    const rows = []
    for (const d of [...descs].reverse()) {
      if (folderOf(d.id)) continue
      rows.push([d, 0])
      if (d.type === 'folder' && !d.collapsed) for (const cid of [...d.children].reverse()) { const c = descs.find(x => x.id === cid); if (c) rows.push([c, 1]) }
    }
    for (const [d, depth] of rows) {
      const li = document.createElement('li')
      li.dataset.id = d.id
      li.className = [selected.includes(d.id) ? 'active' : '', d.type === 'folder' ? 'folder' : '', depth ? 'inside' : ''].join(' ').trim()
      li.draggable = !d.locked
      li.innerHTML = (d.type === 'folder' ? `<button class="twisty" aria-label="Open or close folder">${d.collapsed ? '▸' : '▾'}</button>` : '') +
        `<button class="vis ${d.hidden ? 'off' : ''}" title="${d.hidden ? 'Show' : 'Hide'}" aria-label="Toggle visibility">${eyeIcon}</button>` +
        `<button class="lock ${d.locked ? '' : 'off'}" title="${d.locked ? 'Unlock' : 'Lock'}" aria-label="Toggle lock">${lockIcon}</button>` +
        (d.type === 'folder' ? '<span class="foldermark" aria-hidden="true">▣</span>' : '') + '<span class="name"></span>' +
        (isolated === d.id ? '<span class="tag">alone</span>' : '')
      li.querySelector('.name').textContent = d.name
      li.querySelector('.twisty')?.addEventListener('click', ev => { ev.stopPropagation(); d.collapsed = !d.collapsed; refreshPanels() })
      li.addEventListener('dragstart', ev => { dragId = d.id; ev.dataTransfer.setData('text/plain', d.name) })
      li.addEventListener('dragend', () => { dragId = null })
      li.addEventListener('dragover', ev => { if (dragId && dragId !== d.id) { ev.preventDefault(); li.dataset.drop = d.type === 'folder' ? 'into' : 'out' } })
      li.addEventListener('dragleave', () => { delete li.dataset.drop })
      li.addEventListener('drop', ev => { ev.preventDefault(); delete li.dataset.drop; if (dragId) moveToFolder(dragId, d.type === 'folder' ? d.id : folderOf(d.id)?.id || null); dragId = null })
      li.querySelector('.vis').addEventListener('click', ev => { ev.stopPropagation(); d.hidden = !d.hidden; objects.get(d.id).visible = !d.hidden; commit() })
      li.querySelector('.lock').addEventListener('click', ev => { ev.stopPropagation(); d.locked = !d.locked; if (d.locked) select(selected.filter(x => x !== d.id)); commit() })
      li.addEventListener('click', ev => { if (d.locked) return; select(ev.shiftKey ? [...new Set([...selected, d.id])] : [d.id]) })
      li.querySelector('.name').addEventListener('dblclick', () => {
        const input = document.createElement('input'); input.value = d.name; input.setAttribute('aria-label', 'Object name')
        li.querySelector('.name').replaceWith(input); input.focus(); input.select()
        const done = () => { const v = input.value.trim(); if (v && v !== d.name) { d.name = v; commit() } else refreshPanels() }
        input.addEventListener('blur', done)
        input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = d.name; input.blur() } })
      })
      list.appendChild(li)
    }
    const buttons = $('outlinerButtons'); buttons.innerHTML = ''
    const make = (label, title, fn, disabled) => {
      const b = document.createElement('button'); b.className = 'text'; b.textContent = label; b.title = title; b.disabled = disabled
      b.addEventListener('click', fn); buttons.appendChild(b)
    }
    make('Duplicate', 'Duplicate (Ctrl/Cmd+D)', duplicate, !selected.length)
    make('Folder', 'Put the selected objects in a new folder (Ctrl/Cmd+G)', groupSelected, !selected.length)
    make('Delete', 'Delete (Delete)', deleteSelected, !selected.length)
    make('Cut', 'Cut (Ctrl/Cmd+X)', cut, !selected.length)
    make('Paste', 'Paste (Ctrl/Cmd+V)', paste, !clip)
    list.ondragover = ev => { if (dragId && ev.target === list) ev.preventDefault() }
    list.ondrop = ev => { if (dragId && ev.target === list) { ev.preventDefault(); moveToFolder(dragId, null) } }
  }

  // Puts an object in a folder (or, with null, back at the top), keeping where it is in the world.
  function moveToFolder(id, folderId) {
    const d = descs.find(x => x.id === id); if (!d || d.type === 'folder' && folderId) return
    const from = folderOf(id)
    if ((from?.id || null) === folderId) return
    if (from) from.children = from.children.filter(c => c !== id)
    const target = folderId ? descs.find(x => x.id === folderId) : null
    if (target) target.children.push(id)
    const o = objects.get(id)
    ;(target ? objects.get(target.id) : world).attach(o)
    d.position = o.position.toArray().map(round1)
    d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => round1(r / DEG))
    d.scale = o.scale.toArray().map(v => Math.round(v * 1000) / 1000)
    rebuildAll(); commit()
    ctx.say(target ? `${d.name} is in ${target.name}.` : `${d.name} is out of its folder.`)
  }

  function groupSelected() {
    const ids = selected.filter(id => { const d = descs.find(x => x.id === id); return d && d.type !== 'folder' })
    if (!ids.length) { ctx.say('Select objects first (Shift-click to add), then Ctrl/Cmd+G.'); return }
    for (const id of ids) { const f = folderOf(id); if (f) { f.children = f.children.filter(c => c !== id); world.attach(objects.get(id)) } }
    for (const id of ids) {   // their place in the world, now that they sit at the top
      const o = objects.get(id), d = descs.find(x => x.id === id)
      d.position = o.position.toArray().map(round1); d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => round1(r / DEG)); d.scale = o.scale.toArray().map(v => Math.round(v * 1000) / 1000)
    }
    const folder = { id: uid(), name: nameFor('Folder'), type: 'folder', children: ids, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], hidden: false, locked: false }
    descs.push(folder)
    rebuildAll(); select([folder.id]); commit()
    ctx.say(`${ids.length} object${ids.length === 1 ? '' : 's'} in ${folder.name}. Move, hide or lock the folder to do it to everything inside.`)
  }

  function ungroup(folder) {
    for (const id of folder.children) world.attach(objects.get(id))
    for (const id of folder.children) {
      const o = objects.get(id), d = descs.find(x => x.id === id)
      d.position = o.position.toArray().map(round1); d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => round1(r / DEG)); d.scale = o.scale.toArray().map(v => Math.round(v * 1000) / 1000)
    }
    const ids = folder.children
    descs = descs.filter(d => d !== folder)
    if (isolated === folder.id) isolated = null
    rebuildAll(); select(ids); commit()
  }

  function isolate(folder) {
    isolated = isolated === folder.id ? null : folder.id
    rebuildAll(); refreshPanels()
    ctx.say(isolated ? `Showing ${folder.name} alone. Isolate again to show everything.` : 'Showing everything.')
  }

  // Properties: the selected object, light, or (nothing selected) the scene.
  function renderProperties() {
    const box = $('properties'); box.innerHTML = ''
    if (edit?.active) { edit.renderProperties(box); return }
    const row = html => { box.insertAdjacentHTML('beforeend', html); return box.lastElementChild }
    const num = (label, id, value, step, onChange) => {
      const el = row(`<label class="prop" for="${id}"><span>${label}</span><input type="number" id="${id}" step="${step}" value="${value}"></label>`)
      el.querySelector('input').addEventListener('change', e => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); e.target.blur() })
    }
    const triple = (label, prefix, values, step, onChange) => {
      const el = row(`<div class="prop triple"><span>${label}</span>${['x', 'y', 'z'].map((a, i) => `<input type="number" id="${prefix}-${a}" aria-label="${label} ${a}" step="${step}" value="${values[i]}">`).join('')}</div>`)
      el.querySelectorAll('input').forEach((input, i) => input.addEventListener('change', e => {
        const v = Number(e.target.value); if (Number.isFinite(v)) onChange(i, v); e.target.blur()
      }))
    }
    const choice = (label, id, value, options, onChange) => {
      const el = row(`<label class="prop" for="${id}"><span>${label}</span><select id="${id}">${options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`)
      const sel = el.querySelector('select'); sel.value = String(value)
      sel.addEventListener('change', () => { onChange(sel.value); sel.blur() })
    }
    const check = (label, id, value, onChange) => {
      const el = row(`<label class="prop" for="${id}"><span>${label}</span><input type="checkbox" id="${id}" ${value ? 'checked' : ''}></label>`)
      el.querySelector('input').addEventListener('change', e => onChange(e.target.checked))
    }

    if (!selected.length) {
      row('<h3>Scene</h3>')
      const set = settings.set || setDefaults('none')
      choice('Set', 'prop-set', set.name, Object.entries(SETS), v => {
        settings.set = setDefaults(v)
        settings.lighting = v === 'none' ? (settings.lighting === 'set' ? 'studio' : settings.lighting) : 'set'
        applyLighting(); commit(); frame()
        ctx.say(v === 'none' ? 'Back to the plain floor and grid.' : `${SETS[v]}: its own lights, background and reflections. Change its colour, fog, shine and mood below.`)
      })
      if (set.name !== 'none') {
        const dial = (fn, done = true) => { fn(); applyLighting(); if (done) commit() }
        const col = row(`<label class="prop" for="prop-set-color"><span>Set colour</span><input type="color" id="prop-set-color" value="${set.color}"></label>`)
        col.querySelector('input').addEventListener('change', e => dial(() => { set.color = e.target.value }))
        const range = (id, label, key) => {
          const el = row(`<label class="prop" for="${id}"><span>${label}</span><input type="range" id="${id}" min="0" max="100" value="${set[key]}"><span class="val">${set[key]}%</span></label>`)
          const input = el.querySelector('input'), val = el.querySelector('.val')
          input.addEventListener('input', () => { val.textContent = `${input.value}%` })
          input.addEventListener('change', () => dial(() => { set[key] = Number(input.value) }))
        }
        range('prop-set-fog', 'Fog', 'fog')
        if (set.name !== 'cove') range('prop-set-shine', 'Floor shine', 'shine')
        choice('Light mood', 'prop-set-mood', set.mood, Object.entries(MOODS), v => dial(() => { set.mood = v }))
      }
      choice('Lighting', 'prop-lighting', settings.lighting, Object.entries(LIGHTING).filter(([k]) => k !== 'set' || set.name !== 'none'), v => { settings.lighting = v; applyLighting(); commit() })
      if (settings.lighting === 'sun') {
        num('Sun angle °', 'prop-sun-angle', settings.sunAngle, 5, v => { settings.sunAngle = v; applyLighting(); commit() })
        num('Sun height °', 'prop-sun-height', settings.sunHeight, 5, v => { settings.sunHeight = Math.max(5, Math.min(90, v)); applyLighting(); commit() })
      }
      const bg = row(`<label class="prop" for="prop-bg"><span>Background</span><input type="color" id="prop-bg" value="${settings.background}"></label>`)
      bg.querySelector('input').addEventListener('change', e => { settings.background = e.target.value; applyLighting(); commit() })
      check('Ground and grid', 'prop-ground', settings.ground, v => { settings.ground = v; applyLighting(); commit() })
      choice('Keys', 'prop-keymap', settings.keymap || 'drampt', [['drampt', 'drampt (W/E/R)'], ['blender', 'Blender (G/R/S, Tab)']],
        v => { settings.keymap = v; commit(); renderTools(); ctx.say(v === 'blender' ? 'Blender keys: G move, R rotate, S scale, Tab edit, X delete, numpad 1/3/7 views.' : 'drampt keys: W move, E rotate, R scale.') })
      row('<p class="note">Select an object to change its position, finish and colour. Paste an image while an object is selected to use it as fabric.</p>')
      return
    }
    const d = descs.find(x => x.id === selected[0])
    const o = objects.get(d.id)
    row(`<h3>${selected.length > 1 ? `${selected.length} selected: ` : ''}${escapeHtml(d.name)}</h3>`)
    if (d.type === 'folder') {
      row(`<p class="note">A folder of ${d.children.length} object${d.children.length === 1 ? '' : 's'}. Moving, hiding or locking it does the same to everything inside.</p>`)
      const back = () => { o.position.fromArray(d.position); o.rotation.set(...d.rotation.map(r => r * DEG)); o.scale.fromArray(d.scale); commit() }
      triple('Position cm', 'prop-pos', d.position, 1, (i, v) => { d.position[i] = v; back() })
      triple('Rotation °', 'prop-rot', d.rotation, 5, (i, v) => { d.rotation[i] = v; back() })
      triple('Scale %', 'prop-scale', d.scale.map(s => Math.round(s * 1000) / 10), 5, (i, v) => { d.scale[i] = v / 100; back() })
      row(`<button id="prop-isolate" class="text" aria-pressed="${isolated === d.id}" title="Show only this folder">Isolate</button>`).addEventListener('click', () => isolate(d))
      row('<button id="prop-ungroup" class="text" title="Take everything out of the folder and remove it">Ungroup</button>').addEventListener('click', () => ungroup(d))
      return
    }
    if (d.type !== 'light' && d.type !== 'camera') {
      row('<button id="prop-edit-shape" class="text" title="Shape this object (double-click it, or Tab)">✎ Edit shape</button>')
        .addEventListener('click', () => edit.enter(d.id))
    }
    if (d.type === 'imported' || d.type === 'model') {
      row('<button id="prop-place" class="text" title="Stand it on the floor at the middle of the set, facing the front">Place on set</button>').addEventListener('click', () => placeOnSet(d))
    }
    const writeBack = () => { o.position.fromArray(d.position); o.rotation.set(...d.rotation.map(r => r * DEG)); o.scale.fromArray(d.scale); commit() }
    triple('Position cm', 'prop-pos', d.position, 1, (i, v) => { d.position[i] = v; writeBack() })
    if (d.type !== 'light') {
      triple('Rotation °', 'prop-rot', d.rotation, 5, (i, v) => { d.rotation[i] = v; writeBack() })
      if (d.type !== 'camera') triple('Scale %', 'prop-scale', d.scale.map(s => Math.round(s * 1000) / 10), 5, (i, v) => { d.scale[i] = v / 100; writeBack() })
    }
    if (d.type === 'camera') { cameraTools.renderProperties(box, d); return }
    if (d.type === 'model') {
      for (const [k, label] of [['height', 'Height cm'], ['bust', 'Bust cm'], ['waist', 'Waist cm'], ['hip', 'Hip cm'], ['inseam', 'Inseam cm'], ['shoulder', 'Shoulder width cm'], ['arm', 'Arm length cm']]) {
        num(label, `prop-model-${k}`, d.params[k], 1, v => { d.params[k] = Math.max(10, Math.min(250, v)); rebuildOne(d.id); commit() })
      }
    }
    if (d.type === 'light') {
      const lightCol = row(`<label class="prop" for="prop-lcolor"><span>Colour</span><input type="color" id="prop-lcolor" value="${d.color}"></label>`)
      lightCol.querySelector('input').addEventListener('change', e => { d.color = e.target.value; rebuildOne(d.id); commit() })
      num('Intensity', 'prop-intensity', d.intensity, 0.1, v => { d.intensity = Math.max(0, v); rebuildOne(d.id); commit() })
      check('Shadows', 'prop-shadow', d.castShadow, v => { d.castShadow = v; rebuildOne(d.id); commit() })
      num('Softness', 'prop-softness', d.softness, 1, v => { d.softness = Math.max(0, v); rebuildOne(d.id); commit() })
      if (d.kind === 'spot') {
        num('Angle °', 'prop-angle', d.angle, 1, v => { d.angle = Math.max(1, Math.min(89, v)); rebuildOne(d.id); commit() })
        num('Penumbra', 'prop-penumbra', d.penumbra, 0.05, v => { d.penumbra = Math.max(0, Math.min(1, v)); rebuildOne(d.id); commit() })
      }
      return
    }
    choice('Finish', 'prop-finish', d.material.finish, Object.entries(FINISHES).map(([k, f]) => [k, f.name]),
      v => { d.material.finish = v; if (METALS[v]) d.material.color = METALS[v].color; rebuildOne(d.id); commit() })
    if (d.relief) row('<p class="note">Has relief: open ✎ Edit shape → Relief to paint more, change the patina or the relief layers.</p>')
    if (d.material.texture) {
      num('Fabric repeat', 'prop-texscale', d.material.texScale, 0.5, v => { d.material.texScale = Math.max(0.1, v); rebuildOne(d.id); commit() })
      row('<button id="prop-remove-texture" class="text">Remove fabric image</button>').addEventListener('click', () => { d.material.texture = null; rebuildOne(d.id); commit() })
    }
    {   // Mirror on X, Y, Z: live mirror images of the piece (a faint plane shows each mirror)
      const el = row('<div class="prop mirrorrow"><span title="Live mirror images of this piece">Mirror</span></div>')
      const was = d.mirror === true ? { x: true } : d.mirror || {}, on = { x: !!was.x, y: !!was.y, z: !!was.z }
      symToggles(html => { el.insertAdjacentHTML('beforeend', html); return el.lastElementChild }, on, 'prop-mirror', () => {
        if (!on.x && !on.y && !on.z) d.mirror = false
        else {
          d.mirror = { at: was.at && d.mirror !== true ? was.at : defaultMirrorAt(d) }
          if (was.frame) d.mirror.frame = was.frame
          for (const a of ['x', 'y', 'z']) if (on[a]) d.mirror[a] = true
        }
        rebuildOne(d.id); commit()
      }, null)
    }
    if (d.type === 'dressform') {
      for (const [k, label] of [['bust', 'Bust cm'], ['waist', 'Waist cm'], ['hip', 'Hip cm'], ['height', 'Torso height cm']]) {
        num(label, `prop-${k}`, d.params[k], 1, v => { d.params[k] = Math.max(20, Math.min(200, v)); rebuildOne(d.id); commit() })
      }
    }
    if (d.drawn) {
      choice('Form', 'prop-form', d.type, [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']], v => draw.switchForm(d.id, v))
    }
    if (isLine(d) && selected.every(id => { const x = descs.find(y => y.id === id); return x && isLine(x) })) {
      const n = selected.length
      const el = row(`<div class="prop stack"><span>${n === 1 ? 'Line' : `${n} lines`} → form</span><div class="seg" role="group" aria-label="Make a form from the selected lines"></div></div>`)
      for (const [mode, label] of [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]) {
        const b = document.createElement('button'); b.textContent = label; b.id = `prop-lines-${mode}`
        b.title = `${label} the selected line${n === 1 ? '' : 's'}, joined end to end, into one form`
        b.addEventListener('click', () => draw.linesToForm([...selected], mode)); el.querySelector('.seg').appendChild(b)
      }
    }
    if (isLine(d)) choice('Section', 'prop-section', d.tube.profile || 'round', SECTION_LIST, v => { setSection(d, v); rebuildOne(d.id); commit() })
    if (isLine(d)) {
      const w = Math.round(Math.max(...d.tube.r) * 20) / 10
      num('Width cm', 'prop-tube-width', w, 0.1, v => { const k = Math.max(0.05, v) / (w || 1); d.tube.r = d.tube.r.map(r => Math.round(r * k * 100) / 100); rebuildOne(d.id); commit() })
    }
    if (d.source) {
      num(d.type === 'inflate' ? 'Puff cm' : d.type === 'extrude' ? 'Depth cm' : 'Unused', 'prop-depth', d.source.depth, 0.5,
        v => { d.source.depth = Math.max(0.2, v); rebuildOne(d.id); commit() })
      num('Scale cm / 100 px', 'prop-srcscale', d.source.scale, 1, v => { d.source.scale = Math.max(0.5, v); rebuildOne(d.id); commit() })
      if (d.type === 'extrude') num('Bevel cm', 'prop-bevel', d.source.bevel ?? 0.6, 0.1, v => { d.source.bevel = Math.max(0, Math.min(2, v)); rebuildOne(d.id); commit() })
      if (d.source.uid) row('<button id="prop-rebuild" class="text" title="Rebuild from the 2D shape as it is now">Rebuild from drawing</button>').addEventListener('click', () => {
        const pts = ctx.find2DShape(d.source.uid)
        if (!pts) { ctx.say('The 2D shape this came from is gone, so this form keeps its last shape.'); return }
        d.source.points = pts; delete d.source.path; delete d.source.center; delete d.shape?.sculpt
        rebuildOne(d.id); commit(); ctx.say('Rebuilt from the drawing.')
      })
    }
  }

  const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  function refreshStatus() {
    if (!visible) return
    $('zoomLabel').textContent = VIEWS[viewName]
    const n = descs.filter(solid).length, l = descs.filter(d => d.type === 'light').length
    $('sizeLabel').textContent = `3D · ${n} object${n === 1 ? '' : 's'}${l ? ` · ${l} light${l === 1 ? '' : 's'}` : ''}`
    $('cursorLabel').textContent = LIGHTING[settings.lighting] + ' lighting'
  }

  // ---- editing
  function duplicate() {
    if (!selected.length) return
    const copy = (id, shift) => {
      const d = JSON.parse(JSON.stringify(descs.find(x => x.id === id)))
      d.id = uid(); d.name = nameFor(d.name.replace(/ \d+$/, '')); d.position[0] += shift
      if (d.type === 'folder') d.children = d.children.map(c => copy(c, 0))   // a folder's copy holds copies
      descs.push(d); return d.id
    }
    const copies = selected.map(id => {
      const id2 = copy(id, 20), f = folderOf(id)
      if (f && descs.find(x => x.id === id2).type !== 'folder') f.children.push(id2)
      return id2
    })
    rebuildAll(); select(copies); commit()
  }
  function removeSelected() {
    if (!selected.length) return
    const gone = new Set(selected)
    for (const d of descs) if (d.type === 'folder' && gone.has(d.id)) for (const c of d.children) gone.add(c)   // a folder goes with its contents
    for (const d of descs) if (d.type === 'folder') d.children = d.children.filter(c => !gone.has(c))
    for (const id of gone) relief.forget(id)
    descs = descs.filter(d => !gone.has(d.id))
    selected = []; rebuildAll(); commit()
  }

  // ---- Select all (Ctrl/Cmd+A): every piece you can see and change. Lights, cameras and the set
  // stay out, as Cleanse leaves them. Delete with everything selected is a Cleanse.
  const selectablePieces = () => descs.filter(d => solid(d) && shown(d) && !d.locked && !d.hidden).map(d => d.id)
  function selectAll() {
    if (edit.active) { edit.ops.selectAll(); return }
    const ids = selectablePieces()
    if (!ids.length) { ctx.say('Nothing to select.'); return }
    select(ids)
    ctx.say(`Selected every piece (${ids.length}). Delete clears them with a Cleanse.`)
  }
  const allSelected = () => { const all = selectablePieces(); return selected.length > 1 && all.length === selected.length && all.every(id => selected.includes(id)) }
  function deleteSelected() { if (allSelected()) cleanse({ ids: selected.slice() }); else removeSelected() }

  // ---- Cut, copy, paste (Ctrl/Cmd+X, C, V). The pieces are kept here, in the page: Ctrl+C also
  // opens the Copy list (an image or a 3D file for other programs). A paste lands where the
  // pieces were if they are gone (cut), else 20 cm along, and further each time.
  let clip = null, pasteTimer = 0
  function copySelection() {
    if (!selected.length) return 0
    const ids = new Set(selected)
    for (const d of descs) if (d.type === 'folder' && ids.has(d.id)) for (const c of d.children) ids.add(c)
    clip = { items: descs.filter(d => ids.has(d.id)).map(d => JSON.parse(JSON.stringify(d))), pastes: 0 }
    return clip.items.length
  }
  function cut() {
    if (edit.active) return
    if (!selected.length) { ctx.say('Select a piece to cut.'); return }
    const n = copySelection(); removeSelected()
    ctx.say(`Cut ${n} piece${n === 1 ? '' : 's'}. Ctrl/Cmd+V pastes ${n === 1 ? 'it' : 'them'} back.`)
  }
  function paste() {
    clearTimeout(pasteTimer); pasteTimer = 0
    if (edit.active || !visible) return false
    if (!clip) { ctx.say('Nothing to paste: select pieces and press Ctrl/Cmd+C or X first.'); return false }
    const ids = new Map(clip.items.map(d => [d.id, uid()]))
    const inFolder = new Set(clip.items.filter(d => d.type === 'folder').flatMap(d => d.children))
    const still = clip.items.some(d => descs.some(x => x.id === d.id))
    clip.pastes++
    const shift = 20 * (still ? clip.pastes : clip.pastes - 1)
    const made = []
    for (const src of clip.items) {
      const d = JSON.parse(JSON.stringify(src))
      d.id = ids.get(src.id)
      d.name = descs.some(x => x.name === src.name) || made.some(x => x.name === src.name) ? nameFor(src.name.replace(/ \d+$/, '')) : src.name
      if (!inFolder.has(src.id) && d.position) d.position[0] = round1(d.position[0] + shift)
      if (d.type === 'folder') d.children = d.children.map(c => ids.get(c)).filter(Boolean)
      descs.push(d); made.push(d)
    }
    rebuildAll(); select(made.filter((d, i) => !inFolder.has(clip.items[i].id)).map(d => d.id)); commit()
    ctx.say(`Pasted ${made.length} piece${made.length === 1 ? '' : 's'}.`)
    return true
  }
  // Ctrl+V: the page's paste event decides (a picture on the clipboard becomes fabric); if the
  // browser sends none, the pieces are pasted a moment later.
  function pasteSoon() { clearTimeout(pasteTimer); pasteTimer = setTimeout(paste, 150) }
  function pasteCancel() { clearTimeout(pasteTimer); pasteTimer = 0 }

  // ---- Show depth: after Draw makes a piece the view turns 30° round it and back, so a form
  // drawn facing you shows it has depth. Any touch, click or scroll ends it at once.
  let peeking = null
  function peek(at) {
    if (viewName !== 'persp' || cameraTools.looking || peeking || !visible) return
    const t = (at || controls.target).clone(), start = camera.position.clone(), aim = controls.target.clone(), t0 = performance.now()
    const A = 30 * DEG, OUT = 450, HOLD = 300, BACK = 450, Y = new THREE.Vector3(0, 1, 0)
    const ease = k => k * k * (3 - 2 * k)
    peeking = { start, aim }
    const step = now => {
      if (!peeking) return
      const e = now - t0
      const k = e < OUT ? ease(e / OUT) : e < OUT + HOLD ? 1 : e < OUT + HOLD + BACK ? 1 - ease((e - OUT - HOLD) / BACK) : -1
      if (k < 0) { endPeek(); return }
      camera.position.copy(start).sub(t).applyAxisAngle(Y, A * k).add(t)
      controls.target.copy(aim).sub(t).applyAxisAngle(Y, A * k).add(t)
      camera.lookAt(controls.target); invalidate()
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  function endPeek() {
    if (!peeking) return
    camera.position.copy(peeking.start); controls.target.copy(peeking.aim); camera.lookAt(controls.target)
    peeking = null; invalidate()
  }
  wrap.addEventListener('pointerdown', endPeek, { capture: true })
  wrap.addEventListener('wheel', endPeek, { capture: true, passive: true })

  // ---- Cleanse (Ctrl/Cmd+E): the pieces go; the set, its lights and the cameras stay. A light
  // band sweeps across the view and each piece vanishes as it passes. Esc during the sweep
  // stops it; one undo brings everything back; the scene before is kept in the browser too.
  const keepOnCleanse = d => d.type === 'light' || d.type === 'camera'
  let cleansing = null
  // `ids`: wipe just these pieces (Delete after Select all: hidden and locked pieces stay).
  function cleanse({ instant = false, ids = null } = {}) {
    if (cleansing) return
    if (!descs.some(d => !keepOnCleanse(d)) || (ids && !ids.length)) { ctx.say('Nothing to cleanse.'); return }
    const goes = ids ? new Set(ids) : null
    const wiped = d => goes ? goes.has(d.id) : !keepOnCleanse(d)
    edit.leave(true); cameraTools.stopPreview()
    try { localStorage.setItem('drampt.cleansed3d.v1', current) } catch (_) { /* full or blocked */ }
    const finish = () => {
      for (const d of descs) if (wiped(d)) relief.forget(d.id)
      descs = descs.filter(d => !wiped(d))
      for (const d of descs) if (d.type === 'folder') d.children = d.children.filter(c => descs.some(x => x.id === c))
      selected = []; rebuildAll(); commit()
      ctx.say('Cleansed: the pieces are gone; the set, lights and cameras stayed. Ctrl/Cmd+Z brings them back.')
    }
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return }
    const r = canvas.getBoundingClientRect()
    const pieces = descs.filter(d => wiped(d) && d.type !== 'folder').map(d => objects.get(d.id)).filter(Boolean)
    const was = pieces.map(o => o.visible)
    const xs = pieces.map(o => { const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera); return (c.x + 1) / 2 * r.width })
    const band = document.createElement('div'); band.className = 'cleanse-band'
    canvas.parentElement.appendChild(band)
    const t0 = performance.now(), D = 450
    cleansing = { cancel() { cleansing = null; band.remove(); pieces.forEach((o, i) => { o.visible = was[i] }); invalidate(); ctx.say('Cleanse stopped: nothing was wiped.') } }
    const step = now => {
      if (!cleansing) return
      const t = Math.min(1, (now - t0) / D), x = t * (r.width + 160) - 80
      band.style.transform = `translateX(${x}px)`
      pieces.forEach((o, i) => { if (xs[i] < x) o.visible = false })
      invalidate()
      if (t < 1) { requestAnimationFrame(step); return }
      cleansing = null; band.remove(); finish()
    }
    requestAnimationFrame(step)
  }
  // The scene as it was before the last Cleanse, if it's still kept.
  function bringBackCleansed() {
    let saved = null
    try { saved = localStorage.getItem('drampt.cleansed3d.v1') } catch (_) { /* blocked */ }
    if (!saved) return false
    restore(saved); commit()
    ctx.say('The cleansed scene is back.')
    return true
  }
  const hasCleansed = () => { try { return !!localStorage.getItem('drampt.cleansed3d.v1') } catch (_) { return false } }

  async function sendTo2D() {
    if (!hasContent()) { ctx.say('Add something in 3D first.'); return }
    const blob = await toPngBlob()
    await ctx.placeImageIn2D(blob)
  }

  function setColor(css) {
    const ds = selected.map(id => descs.find(x => x.id === id)).filter(d => d && d.type !== 'light')
    for (const d of ds) { d.material.color = css; rebuildOne(d.id) }   // (relief colours follow: the colour map is made from it)
    if (ds.length) commit()
    renderTools()
  }

  function pasteImage(file) {
    const ds = selected.map(id => descs.find(x => x.id === id)).filter(d => d && d.type !== 'light')
    if (!ds.length) { ctx.say('Select an object first, then paste an image to use it as fabric.'); return }
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const s = Math.min(1, 1024 / Math.max(img.width, img.height))
        const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        const url = c.toDataURL('image/jpeg', 0.88)
        for (const d of ds) { d.material.texture = url; d.material.texScale = d.material.texScale || 1; rebuildOne(d.id) }
        commit(); ctx.say('Fabric applied. Change its repeat in Properties.')
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  // ---- left-hand keys (1.1.11): app.js asks here first while 3D is on. Edit mode and Draw have their
  // own uses; with another tool, Alt+1/2/3 mirror the selected piece. Returns the readout's text,
  // or false for a key left to its usual job.
  function adjust(action, value) {
    if (edit.active) return edit.adjust(action, value)
    if (action === 'draw-kind' && settings.keymap === 'blender') return false     // (G stays Blender's move)
    if (tool === 'draw') return draw.adjust(action, value) ?? (action === 'opacity' ? 'Opacity is for 2D brushes' : false)
    if (action.startsWith('sym-') && selected.length === 1) {
      const d = descs.find(x => x.id === selected[0])
      if (!d || ['light', 'camera', 'folder'].includes(d.type)) return false
      const a = action.slice(4)
      if (a === 'y' && !d.mirror?.y) return 'No Y mirror in 3D: Alt+1 is X, Alt+3 is Z'
      toggleMirror(d, a)
      return `Mirror ${a.toUpperCase()} ${(d.mirror && d.mirror[a]) ? 'on' : 'off'}`
    }
    return false
  }

  // The key map's jobs for the tool in hand (app.js adds the left-hand keys).
  function keyJobs() {
    const blender = settings.keymap === 'blender', jobs = {}
    if (edit.active) {
      const tab = edit.tab
      Object.assign(jobs, { Tab: 'Done', KeyF: 'Frame' })
      if (tab === 'points') Object.assign(jobs, { Digit1: 'Points', Digit2: 'Edges', Digit3: 'Faces', KeyE: 'Extrude', KeyX: 'Delete' })
      if (tab === 'sculpt') Object.assign(jobs, { KeyG: 'Grab', KeyS: 'Smooth', KeyX: 'Draw' })
      const short = tab === 'relief' ? { 'smooth-down': 'Depth −', 'smooth-up': 'Depth +' } : tab === 'sculpt' ? { 'smooth-down': 'Strength −', 'smooth-up': 'Strength +' } : null
      return { title: `Edit mode · ${tab[0].toUpperCase()}${tab.slice(1)}`, jobs, blender: true, short, lh: tab === 'sculpt' || tab === 'relief' }
    }
    for (const t of TOOLS) if (t.key) jobs[t.key === '`' ? 'Backquote' : `Key${t.key.toUpperCase()}`] = t.name
    Object.assign(jobs, { KeyF: 'Frame', KeyX: blender ? 'Delete' : jobs.KeyX, KeyH: 'Hide' })
    if (blender) Object.assign(jobs, { KeyG: 'Move', KeyR: 'Rotate', KeyS: 'Scale', KeyW: undefined, KeyE: undefined })
    const t = TOOLS.find(x => x.id === tool)
    return { title: `3D · ${t.name}`, jobs, blender, short: tool === 'draw' ? null : { 'draw-kind': 'Ink ⇄ Forms (Draw)' } }
  }

  // ---- keyboard (app.js passes keys here while 3D is on)
  function keydown(ev) {
    endPeek()
    if (edit.keydown(ev)) return true
    if (tool === 'draw' && draw.keydown(ev)) return true
    if (cameraTools.keydown(ev)) return true
    const mod = ev.metaKey || ev.ctrlKey, key = ev.key.toLowerCase()
    if (ev.key === 'Tab' && !mod) { ev.preventDefault(); if (selected.length) edit.enter(selected[0]); else ctx.say('Select an object, then Tab (or double-click it) to shape it.'); return true }
    if (settings.keymap === 'blender' && !mod) {
      const views = { Numpad1: 'front', Numpad3: 'right', Numpad7: 'top', Numpad5: 'persp' }
      if (views[ev.code]) { setView(ev.code === 'Numpad1' && ev.ctrlKey ? 'back' : views[ev.code]); return true }
      if (key === 'g') { setTool('move'); return true }
      if (key === 'r') { setTool('rotate'); return true }
      if (key === 's') { setTool('scale'); return true }
      if (key === 'x') { deleteSelected(); return true }
      if (key === 'w' || key === 'e') return true
    }
    if (ev.key === 'Control' || ev.key === 'Meta') { gizmo.setTranslationSnap(1); gizmo.setRotationSnap(15 * DEG); gizmo.setScaleSnap(0.1); return true }
    if (key === ' ') { if (!spaceHeld) { spaceHeld = true; refreshNavigation() } ev.preventDefault(); return true }
    if (mod && key === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return true }
    if (mod && key === 'y') { ev.preventDefault(); redo(); return true }
    if (mod && key === 'd') { ev.preventDefault(); duplicate(); return true }
    if (mod && key === 'x' && !ev.shiftKey) { ev.preventDefault(); cut(); return true }
    if (mod && key === 'a' && !ev.shiftKey) { ev.preventDefault(); selectAll(); return true }
    if (mod && key === 'v' && !ev.shiftKey) { pasteSoon(); return true }   // (no preventDefault: the paste event comes)
    if (mod && key === 'g') { ev.preventDefault(); groupSelected(); return true }
    if (mod && key === 't') { ev.preventDefault(); setTool('move'); return true }
    if (mod) return false
    if (ev.shiftKey && key === 'a') { ev.preventDefault(); toggleMenu(); return true }
    if (key === 'escape') { if (menuOpen) toggleMenu(false); else select([]); return true }
    if (key === 'delete' || key === 'backspace') { ev.preventDefault(); deleteSelected(); return true }
    if (key === 'f') { frame(); return true }
    if (key === 'h' && ev.altKey) { for (const d of descs) d.hidden = false; rebuildAll(); commit(); return true }
    if (key === 'h') { for (const id of selected) { const d = descs.find(x => x.id === id); d.hidden = true } rebuildAll(); select([]); commit(); return true }
    if (key === 'z' && !ev.shiftKey && !ev.altKey) { if (!ev.repeat && !zoomHold) zoomHoldStart(); return true }
    const t = TOOLS.find(x => x.key === key)
    if (t) { setTool(t.id); return true }
    return false
  }
  function keyup(ev) {
    cameraTools.keyup(ev)
    draw.keyup(ev)
    if (ev.key.toLowerCase() === 'z') zoomHoldEnd()
    if (ev.key === 'Control' || ev.key === 'Meta') applySnap()
    if (ev.key === ' ') { spaceHeld = false; refreshNavigation() }
  }

  // ---- show / hide
  function show() {
    visible = true
    invalidate()
    resize(); renderTools(); renderOptions(); refreshPanels(); refreshNavigation(); placeFrame()
    loop()
  }
  function hide() { draw.stop(); edit.leave(true); cameraTools.stopPreview(); cameraTools.unlook(); cameraTools.stopWalk(); visible = false; toggleMenu(false); placeFrame(); cameraTools.refresh() }

  // ---- Edit mode (double-click an object)
  const edit = createEditMode({
    canvas, scene, objects, invalidate, say: ctx.say, ask, arrows: ctx.arrows, arrowsNews: ctx.arrowsNews, reach: ctx.reach,
    camera: () => camera,
    descs: () => descs,
    rebuildOne, syncMirror, commit,
    select: ids => { selected = ids; refreshSelection() },
    frame: () => frame(),
    refresh: () => { renderOptions(); refreshPanels(); refreshSelection(); renderTools() },
    refreshOptions: () => { renderOptions(); renderTools() },
    relief,
    motifs: () => settings.motifs || [],
    addMotif: m => { settings.motifs = [...(settings.motifs || []), m]; commit() },
    pick2DStamp: () => ctx.pick2DStamp(),
    navigating: () => spaceHeld || ['orbit', 'pan', 'dolly'].includes(tool),
  })

  // ---- the camera: Look through, shots, video, walk (camera3d.js)
  const cameraTools = createCameraTools({
    scene, renderer, controls, wrap, canvas, persp,
    descs: () => descs, objects, selected: () => selected, commit, rebuildOne, invalidate, say: ctx.say,
    refresh: () => { renderOptions(); refreshPanels() }, visible: () => visible,
    setCamera: cam => { camera = cam; controls.object = cam; gizmo.camera = cam; refreshNavigation() },
    setTool: id => setTool(id), setBusy: b => { busy = b }, eyeHeight: () => settings.eyeHeight || 165,
    showHelpers: on => {
      gizmoHelper.visible = helpers.visible = outlines.visible = symPlanes.visible = on
      grid.visible = on && settings.ground && !setBuilt
      for (const d of descs) if (d.type === 'camera') { const o = objects.get(d.id); if (o) o.visible = on && !d.hidden && cameraTools.looking !== d.id }
    },
    subject: () => {
      const box = new THREE.Box3()
      for (const d of descs) if (solid(d) && shown(d)) box.expandByObject(objects.get(d.id))
      if (box.isEmpty()) return null
      const sphere = box.getBoundingSphere(new THREE.Sphere())
      return { center: box.getCenter(new THREE.Vector3()), radius: sphere.radius, size: box.getSize(new THREE.Vector3()) }
    },
    // What a turntable turns: every shown piece at the top (a folder turns as one).
    pieces: () => descs.filter(d => shown(d) && (solid(d) || d.type === 'folder') && !folderOf(d.id)).map(d => objects.get(d.id)).filter(Boolean),
    updateMirrors: () => updateMirrors(),
    saveFile: (name, blob) => ctx.saveFile(name, blob),
    canSend: () => ctx.canSendVideo(),
    sendVideo: v => ctx.sendVideo(v),
  })

  // ---- the Draw tool (draw3d.js)
  // Where Draw's mirrors cross: the selected piece's middle, turned with it; else the middle of the
  // view (the drawing plane's centre), square to the room. (Strokes on a piece use that piece.)
  function drawFrame() {
    const one = selected.length === 1 && objects.get(selected[0]), d = one && descs.find(x => x.id === selected[0])
    if (one && solid(d)) { const part = mainPart(one); part.updateMatrixWorld(true); return { at: new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()), q: part.getWorldQuaternion(new THREE.Quaternion()) } }
    return { at: controls.target.clone(), q: new THREE.Quaternion() }
  }
  const draw = createDrawTool({
    canvas, wrap, scene, invalidate, say: ctx.say, steady: ctx.steady, joinLines: ctx.joinLines,
    arrows: ctx.arrows, arrowAxis: ctx.arrowAxis, arrowsNews: ctx.arrowsNews, sampleWave: ctx.sampleWave, reach: ctx.reach,
    camera: () => camera, viewName: () => viewName, target: () => controls.target.clone(),
    active: () => visible && tool === 'draw' && !edit.active && !spaceHeld && !zoomHold && !cameraTools.looking,
    fingersDraw: () => ctx.fingersDraw?.() ?? false,
    surfaces: () => descs.filter(d => solid(d) && shown(d) && d.type !== 'ink').map(d => objects.get(d.id)).filter(o => o?.visible),
    lineAt, removePieces,
    centre: () => {
      const one = selected.length === 1 && objects.get(selected[0])
      return one ? new THREE.Box3().setFromObject(one).getCenter(new THREE.Vector3()) : controls.target.clone()
    },
    descs: () => descs, addDrawn, rebuildOne, commit, refreshOptions: () => { renderOptions(); invalidate() }, symFrame: drawFrame,
    clickSelect, objectOf: id => objects.get(id), peek, color: () => ctx.getColor(),
    rename: (old, base) => /^(Inflate|Extrude|Revolve) \d+$/.test(old) ? nameFor(base) : old,
  })

  // ---- start
  try {
    const saved = localStorage.getItem(STORE_KEY)
    if (saved) { const data = JSON.parse(saved); descs = data.descs || []; settings = { ...settings, ...(data.settings || {}) } }
  } catch (_) { /* nothing saved, or storage blocked */ }
  rebuildAll(); applySnap()
  current = snapshot()
  // Relief maps are kept in IndexedDB; draw again once they're back.
  const kept = referencedKeys(current)
  if (kept.size) restorePersisted(kept).then(() => { rebuildAll(); refreshPanels() })

  // ---- Alt+Q panels (extend.js asks through app.js)
  // What is under the pointer: a piece (it becomes the selection), else the current tool; a tool
  // button, or an Outliner row.
  function panelTarget(x, y, via, spot) {
    const piece = id => ({ key: 'piece', before: () => { if (!selected.includes(id) || selected.length > 1) select([id]) } })
    if (spot) {
      const m = spot.id?.match(/^tool3d-(\w+)$/)
      if (m) return { key: `3d:tool:${m[1]}`, anchor: spot }
      if (spot.closest('#add3d, #menu3d')) return { key: '3d:add', anchor: $('add3d') || spot }
      if (spot.closest('[id^="view-"], #frame3dBtn')) return { key: '3d:views', anchor: spot.closest('.seg') || spot }
      const li = spot.closest('#outliner li[data-id]')
      if (li && !descs.find(d => d.id === li.dataset.id)?.locked) return { ...piece(li.dataset.id), anchor: li }
      return null
    }
    if (edit.active || cameraTools.looking) return null
    const id = pickAt({ clientX: x, clientY: y, pointerType: 'mouse' })
    return id ? { ...piece(id), anchor: screenRect(id) } : { key: toolPanelKey(), canvas: true }
  }
  // Where a piece is on screen (its box's corners, inside the view), so its panel sits beside it.
  function screenRect(id) {
    const o = objects.get(id); if (!o) return null
    const box = new THREE.Box3().setFromObject(o); if (box.isEmpty()) return null
    const r = canvas.getBoundingClientRect(), v = new THREE.Vector3()
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera)
      const sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy)
    }
    const c = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
    return { left: c(x0, r.left, r.right), right: c(x1, r.left, r.right), top: c(y0, r.top, r.bottom), bottom: c(y1, r.top, r.bottom) }
  }
  const toolPanelKey = () => `3d:tool:${tool}`
  function panelSpec(key) {
    if (key === 'piece') {
      if (edit.active) return null
      if (selected.length > 1) return { title: `${selected.length} pieces`, rows: [{ type: 'actions', label: 'Pieces', actions: [
        { label: 'Duplicate', help: 'Copies beside them (Ctrl/Cmd+D).', run: duplicate },
        { label: 'Folder', help: 'Put them in a new folder (Ctrl/Cmd+G).', run: groupSelected },
        { label: 'Cut', help: 'Take them out, ready to paste (Ctrl/Cmd+X).', run: cut },
        { label: 'Delete', help: 'Remove them (Delete). Undo brings them back.', run: deleteSelected },
        { label: 'Frame them', help: 'Turn the view to show them (F).', run: frame }] }] }
      const d = selected.length === 1 && descs.find(x => x.id === selected[0])
      return d ? piecePanel(d) : { title: 'Piece', rows: [{ type: 'info', text: 'Click a piece and its options show here. Right-click a piece, or point at it and press Alt+Q, to open this.' }] }
    }
    if (key === '3d:add') return addPanel()
    if (key === '3d:views') return viewsPanel()
    if (['3d:tool:move', '3d:tool:rotate', '3d:tool:scale'].includes(key)) return transformPanel(key.slice(8))
    if (key === '3d:tool:draw') return { title: 'Draw', wide: true, rows: [...draw.panelRows({ sectionThumbs: () => sectionThumbs(ctx.getColor()) }), ...(ctx.keysRow ? [ctx.keysRow()] : [])] }
    const m = key.match(/^3d:tool:(\w+)$/)
    const t = m && TOOLS.find(x => x.id === m[1])
    if (!t) return null
    return { title: t.name, rows: [
      { type: 'info', text: t.hint, keyText: t.key ? t.key.toUpperCase() : 'Space' },
      { type: 'actions', actions: [{ label: tool === t.id ? 'In use' : 'Use it', disabled: tool === t.id, run: () => setTool(t.id) }] }] }
  }
  // The piece's panel: Colour, Finish (each a little sphere in it), Form, Mirror, Edit shape and
  // what you can do with it. Pointing at a colour, finish or form shows it on the piece; leaving
  // (or Esc) puts it back; a click keeps it, as one undo step. Each choice says what it's for.
  const FINISH_SAY = {
    cotton: 'no shine, soft: jersey, canvas, fleece.',
    satin: 'a soft sheen that moves with the light: satin, silk, nylon.',
    leather: 'a low sheen under a thin top coat: leather, PU.',
    denim: 'matte, with a fine diagonal twill woven in.',
    rubber: 'dull and solid: rubber, silicone, foam soles.',
    metal: 'bright metal in the piece\'s colour: zips, eyelets, buckles.',
    sheer: 'see-through: mesh, organza, chiffon.',
  }
  const EDIT_SAY = {
    points: 'move its corners, edges and faces, like pinning a pattern.',
    curves: 'reshape the outline you drew, point by point.',
    sculpt: 'push, pull and smooth the surface with a brush, like padding or moulding.',
    deform: 'bend, twist, taper or flare the whole piece.',
    relief: 'paint raised or sunken detail: embossing, quilting, a logo.',
  }
  const EDIT_NAMES = { curves: 'Curves', points: 'Points', sculpt: 'Sculpt', deform: 'Deform', relief: 'Relief' }
  const FORM_LIST = [['inflate', 'Inflate'], ['extrude', 'Extrude'], ['revolve', 'Revolve']]
  function piecePanel(d) {
    const pieceActions = [
      { label: 'Duplicate', help: 'A copy beside it (Ctrl/Cmd+D).', run: duplicate },
      { label: 'Folder', help: 'Put it in a new folder, to move, hide and lock pieces together (Ctrl/Cmd+G).', run: groupSelected },
      { label: 'Cut', help: 'Take it out, ready to paste (Ctrl/Cmd+X, then Ctrl/Cmd+V).', run: cut },
      { label: 'Delete', help: 'Remove it (Delete). Undo brings it back.', run: deleteSelected },
      { label: 'Sit on the floor', help: 'Raise or lower it so it rests on the floor.', run: () => sitOnFloor(d) },
      { label: 'Frame it', help: 'Turn the view to show it (F).', run: frame }]
    if (d.type === 'light' || d.type === 'camera' || d.type === 'folder') {
      return { title: d.name, rows: [
        { type: 'info', text: d.type === 'folder' ? `A folder of ${d.children.length}. Moving, hiding or locking it does the same to everything inside.` : d.type === 'light' ? 'A light: its colour, strength and shadows are in Properties.' : 'A camera: Look through it, frame shots and record in Properties.' },
        { type: 'actions', label: d.type === 'folder' ? 'Folder' : 'It', actions: pieceActions.filter(a => ['Duplicate', 'Delete', 'Frame it'].includes(a.label)) }] }
    }
    const rows = []
    const colours = [...new Set([...(ctx.recent?.() || []), ...(ctx.swatches?.() || [])])].slice(0, 30)
    rows.push({ type: 'swatches', label: 'Colour', help: 'Point at a colour to see it on the piece; click to keep it.',
      options: colours.map(c => ({ value: c, label: c })), value: () => d.material.color,
      set: c => ctx.pickColor ? ctx.pickColor(c) : setColor(c), preview: c => tint(d.id, c), previewEnd: endPreviewDescs })
    const thumbs = finishThumbs(d.material.color)
    rows.push({ type: 'cards', label: 'Finish', help: 'What it\'s made of: how light sits on it. Point at one to try it on the piece.',
      options: Object.entries(FINISHES).map(([k, f]) => ({ value: k, label: f.name.replace(' hardware', ''), img: thumbs[k] ? `<img src="${thumbs[k]}" alt="">` : '',
        help: `${f.name}: ${FINISH_SAY[k] || 'a metal for hardware and relief, in its own colour.'}` })),
      value: () => d.material.finish,
      set: v => { finishOf(d, v); rebuildOne(d.id); commit() },
      preview: v => previewDescs([d.id], () => finishOf(d, v)), previewEnd: endPreviewDescs })
    if (d.drawn) {
      const twins = () => descs.filter(x => x.id === d.id || (d.pair && x.pair === d.pair && x.drawn)).map(x => x.id)
      rows.push({ type: 'seg', label: 'Form', help: 'What the outline you drew becomes. Point at one to see it.',
        options: FORM_LIST.map(([v, l]) => ({ value: v, label: l, help: FORM_SAY[v] })), value: () => d.type,
        set: v => draw.switchForm(d.id, v), preview: v => previewDescs(twins(), () => draw.switchForm(d.id, v, true)), previewEnd: endPreviewDescs })
    }
    if (isLine(d)) {
      rows.push({ type: 'range', label: 'Width', unit: ' cm', min: 0.1, max: 6, step: 0.1, help: 'How thick the line is, like the cord, tape or piping it stands for.',
        value: () => Math.round(Math.max(...d.tube.r) * 20) / 10,
        set: v => { const w = Math.max(...d.tube.r) * 2 || 1, k = Math.max(0.05, v) / w; d.tube.r = d.tube.r.map(r => Math.round(r * k * 1000) / 1000); rebuildOne(d.id, true) },
        commit: () => commit() })
      const st = sectionThumbs(d.material.color)
      rows.push({ type: 'cards', label: 'Cross-section', help: 'The shape you would see if you cut the line across. Point at one to see it.',
        options: SECTION_LIST.map(([v, l]) => ({ value: v, label: l, help: SECTION_SAY[v], img: st[v] ? `<img src="${st[v]}" alt="">` : '' })),
        value: () => d.tube.profile || 'round',
        set: v => { setSection(d, v); rebuildOne(d.id); commit() }, preview: v => previewDescs([d.id], () => setSection(d, v)), previewEnd: endPreviewDescs })
      rows.push({ type: 'actions', label: 'Line → form', help: 'Make a solid form from the line, its ends joined.',
        actions: FORM_LIST.map(([m, l]) => ({ label: l, help: FORM_SAY[m], run: () => draw.linesToForm(selected.filter(id => isLine(descs.find(x => x.id === id) || {})), m) })) })
    }
    const mir = () => (d.mirror === true ? { x: true } : d.mirror || {})
    rows.push({ type: 'actions', label: 'Mirror', keys: ['sym-x', 'sym-z'], help: 'A live mirror image across that plane: shape one side, see both.',
      actions: symAxes(mir()).map(a => ({ label: a.toUpperCase(), cls: `xaxis ${a}`, pressed: !!mir()[a], help: `Mirror ${SYM_TITLES[a]}.`, run: () => toggleMirror(d, a) })) })
    if (d.type !== 'ink') {
      rows.push({ type: 'actions', label: 'Edit shape', help: 'Opens Edit mode on that tab. Esc or ✓ Done comes back.',
        actions: tabsFor(d.type).map(t => ({ label: EDIT_NAMES[t], id: `xedit-${t}`, help: `${EDIT_NAMES[t]}: ${EDIT_SAY[t]}`, run: () => edit.enter(d.id, t) })) })
    }
    rows.push({ type: 'actions', label: 'Piece', actions: pieceActions })
    return { title: d.name, wide: true, rows }
  }
  function setSection(d, v) { if (v === 'round') delete d.tube.profile; else d.tube.profile = v }
  // Move, Rotate, Scale: the selected piece's exact numbers, snapping, Sit on the floor.
  function transformPanel(id) {
    const t = TOOLS.find(x => x.id === id), d = selected.length === 1 && descs.find(x => x.id === selected[0])
    const rows = [{ type: 'info', text: t.hint, keyText: t.key.toUpperCase() }]
    if (d && d.type !== 'folder') {
      const back = () => { const o = objects.get(d.id); o.position.fromArray(d.position); o.rotation.set(...d.rotation.map(r => r * DEG)); o.scale.fromArray(d.scale); commit() }
      const xyz = (label, get, put, step, unit, help) => rows.push({ type: 'fields', label, step, unit, help, fields: ['X', 'Y', 'Z'].map((a, i) => ({ label: a, value: () => get(i), set: v => { put(i, v); back() } })) })
      xyz('Position', i => round1(d.position[i]), (i, v) => { d.position[i] = v }, 1, 'cm', 'Where it is, from the middle of the floor: X across, Y up, Z towards you.')
      if (d.type !== 'light') xyz('Rotation', i => round1(d.rotation[i]), (i, v) => { d.rotation[i] = v }, 5, '°', 'How far it is turned round each axis.')
      if (!['light', 'camera'].includes(d.type)) xyz('Scale', i => Math.round(d.scale[i] * 1000) / 10, (i, v) => { d.scale[i] = v / 100 }, 5, '%', '100 % is its own size; type 200 to double it along that axis.')
    } else rows.push({ type: 'info', text: 'Select a piece to type its exact numbers.' })
    rows.push({ type: 'toggle', label: 'Snap', help: 'Moves in 1 cm steps, turns in 15°, scales in 10 % (or hold Ctrl while you drag).', value: () => !!settings.snap, set: v => { settings.snap = v; applySnap(); commit() } })
    if (d && solid(d)) rows.push({ type: 'actions', actions: [{ label: 'Sit on the floor', help: 'Raise or lower it so it rests on the floor.', run: () => sitOnFloor(d) }, { label: 'Frame it', help: 'Turn the view to show it (F).', run: frame }] })
    return { title: t.name, rows }
  }
  function applySnap() {
    gizmo.setTranslationSnap(settings.snap ? 1 : null); gizmo.setRotationSnap(settings.snap ? 15 * DEG : null); gizmo.setScaleSnap(settings.snap ? 0.1 : null)
  }
  // ＋ Add: each shape as a little picture; bodies, forms from your drawing, a file, lights, a camera.
  const ADD_SAY = { box: 'a block: a heel, a bag, a box', sphere: 'a ball: a bead, a button, a bobble', cylinder: 'a tube: a sleeve, a heel, a strap end',
    cone: 'a point: a stud, a spike, a heel', torus: 'a ring: an eyelet, a hoop, a collar', plane: 'a flat sheet: fabric to drape, a label', capsule: 'a rounded rod: a toggle, a zip pull' }
  const addThumbs = new Map()
  function addThumb(k) {
    if (!kit()) return ''
    if (!addThumbs.has(k)) {
      const g = primitiveGeometry(k); g.computeBoundingSphere(); g.scale(1 / g.boundingSphere.radius, 1 / g.boundingSphere.radius, 1 / g.boundingSphere.radius)
      if (k === 'plane') g.rotateX(-Math.PI / 2.6)
      addThumbs.set(k, kitShot(g, { color: '#cfc9c0', finish: 'cotton' }, [1.4, 1.1, 3.2])); g.dispose()
    }
    return addThumbs.get(k)
  }
  function addPanel() {
    const act = (label, help, run) => ({ label, help, run })
    return { title: '＋ Add', wide: true, rows: [
      { type: 'cards', label: 'Shapes', help: 'Click one to add it in the middle of the floor.', options: Object.entries(PRIMITIVES).map(([k, l]) => ({ value: k, label: l, help: `${l}: ${ADD_SAY[k]}.`, img: addThumb(k) ? `<img src="${addThumb(k)}" alt="">` : '' })),
        value: () => null, set: k => addPrimitive(k) },
      { type: 'actions', label: 'Body', actions: [act('Dress form', 'A dress form you can set to your measurements.', addDressForm), act('Model', 'A full body at your measurements.', addModel)] },
      { type: 'actions', label: 'From your drawing', help: 'Select a shape in 2D first.', actions: [
        act('Extrude', 'A flat panel with thickness, like a patch.', () => addFromDrawing('extrude')), act('Inflate', 'Puffed up like a padded panel.', () => addFromDrawing('inflate')),
        act('Revolve', 'Spun round its middle, like a bead or a heel.', () => addFromDrawing('revolve')), act('Loft', 'A skin over 2–5 selected shapes, stacked.', addLoft)] },
      { type: 'actions', label: 'From a file', actions: [act('Import OBJ, GLB or STL…', 'A model from another app, at its real size.', () => importPicker())] },
      { type: 'actions', label: 'Lights and camera', actions: [act('Sun', 'Light from far away, with crisp shadows.', () => addLight('sun')), act('Spot', 'A cone of light, as on a runway.', () => addLight('spot')),
        act('Point', 'A bulb: light in every direction.', () => addLight('point')), act('Camera', 'A camera where you look from now, for shots and video.', addCamera)] },
    ] }
  }
  // Views and lighting: the six views, lighting, the set, the cameras.
  function viewsPanel() {
    const set = settings.set || setDefaults('none'), cams = descs.filter(d => d.type === 'camera')
    const VIEW_SAY = { persp: 'Perspective: as your eye sees it; turn it with a right-drag.', front: 'Front: flat, straight on, as a technical drawing.', back: 'Back: flat, from behind.',
      left: 'Left: flat, from the left side.', right: 'Right: flat, from the right side.', top: 'Top: flat, from above.' }
    const LIGHT_SAY = { set: 'From the set: the set\'s own lights.', studio: 'Studio: soft, even light from all round.', sun: 'Sun: one strong light with sharp shadows.',
      runway: 'Runway: a bright spot from above, a dark room.', flat: 'Flat: no shadows, to see colour plainly.' }
    return { title: 'Views and lighting', wide: true, rows: [
      { type: 'seg', label: 'View', help: 'Where you look from.', options: Object.entries(VIEWS).map(([value, label]) => ({ value, label: label.replace('Perspective', 'Persp.'), help: VIEW_SAY[value] })), value: () => viewName, set: v => setView(v) },
      { type: 'seg', label: 'Lighting', help: 'How the scene is lit.', options: Object.entries(LIGHTING).filter(([k]) => k !== 'set' || set.name !== 'none').map(([value, label]) => ({ value, label, help: LIGHT_SAY[value] })),
        value: () => settings.lighting, set: v => { settings.lighting = v; applyLighting(); commit() } },
      { type: 'seg', label: 'Set', help: 'A room for the pieces: its own floor, walls, lights and reflections.', options: Object.entries(SETS).map(([value, label]) => ({ value, label: label.replace(' (floor and grid)', '').replace('Studio cove', 'Cove').replace('White cube', 'Cube'), help: label })),
        value: () => set.name, set: v => { settings.set = setDefaults(v); settings.lighting = v === 'none' ? (settings.lighting === 'set' ? 'studio' : settings.lighting) : 'set'; applyLighting(); commit(); frame() } },
      { type: 'actions', label: 'Cameras', help: cams.length ? 'Look through one to frame a shot; Esc comes back.' : 'Add a camera to frame shots and record video.', actions: [
        ...cams.map(c => ({ label: `Look through ${c.name}`, help: `See what ${c.name} sees.`, run: () => cameraTools.look(c.id) })),
        { label: '＋ Camera', help: 'A camera where you look from now.', run: addCamera }, { label: 'Frame', help: 'Turn the view to show the selection, or everything (F).', run: frame }] },
    ] }
  }
  function finishOf(d, v) { d.material.finish = v; if (METALS[v]) d.material.color = METALS[v].color }
  function toggleMirror(d, a) {
    const was = d.mirror === true ? { x: true } : d.mirror || {}, on = { x: !!was.x, y: !!was.y, z: !!was.z }
    on[a] = !on[a]
    if (!on.x && !on.y && !on.z) d.mirror = false
    else {
      d.mirror = { at: was.at && d.mirror !== true ? was.at : defaultMirrorAt(d) }
      if (was.frame) d.mirror.frame = was.frame
      for (const k of ['x', 'y', 'z']) if (on[k]) d.mirror[k] = true
    }
    rebuildOne(d.id); commit()
  }
  // Rests it on the floor (the lowest point of the piece at height 0).
  function sitOnFloor(d) {
    const o = objects.get(d.id); if (!o) return
    o.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(o); if (box.isEmpty()) return
    o.position.y -= box.min.y
    d.position = o.position.toArray().map(round1)
    commit(); ctx.say(`${d.name} sits on the floor.`)
  }

  // Previews: the descriptions are kept and put back as they were, or the colour of the meshes is.
  function previewDescs(ids, change) {
    endPreviewDescs()
    const ds = ids.map(id => descs.find(x => x.id === id)).filter(Boolean)
    previewing = { snaps: ds.map(d => [d, JSON.stringify(d)]) }
    change()
    for (const d of ds) rebuildOne(d.id, true)
  }
  function endPreviewDescs() {
    const pv = previewing; previewing = null
    if (!pv) return
    for (const [d, json] of pv.snaps || []) { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, JSON.parse(json)); rebuildOne(d.id, true) }
    for (const [m, c] of pv.tinted || []) m.color.copy(c)
    invalidate()
  }
  function tint(id, css) {
    endPreviewDescs()
    const was = new Map(), col = new THREE.Color(css)
    const each = o => o?.traverse(c => { if (c.isMesh && !c.userData.helper) for (const m of [].concat(c.material)) if (m?.color && !was.has(m)) { was.set(m, m.color.clone()); m.color.copy(col) } })
    each(objects.get(id)); for (const c of mirrors.get(id)?.copies || []) each(c)
    previewing = { tinted: [...was] }
    invalidate()
  }

  // A little sphere in each finish, in the piece's colour (metals in theirs), drawn once per colour
  // by a small renderer of its own. Without a second WebGL context the cards show words only.
  const thumbCache = new Map()
  let thumbKit = null, ballGeo = null
  function kit() {
    if (thumbKit !== null) return thumbKit
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      r.setPixelRatio(1); r.setSize(96, 96); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.9
      const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(r)
      s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose()
      const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-2, 3, 4); s.add(key)
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20); cam.position.set(0, 0, 4.1)
      const mesh = new THREE.Mesh(); s.add(mesh)
      thumbKit = { r, s, cam, mesh }
    } catch (_) { thumbKit = false }      // (no second WebGL context: the cards show words only)
    return thumbKit
  }
  function kitShot(geo, m, eye = [0, 0, 4.1], [w, h] = [96, 96]) {
    const k = kit()
    k.mesh.geometry = geo; k.mesh.material?.dispose?.(); k.mesh.material = makeMaterial(m)
    k.r.setSize(w, h); k.cam.aspect = w / h; k.cam.updateProjectionMatrix()
    k.cam.position.set(...eye); k.cam.lookAt(0, 0, 0)
    k.r.render(k.s, k.cam)
    return k.r.domElement.toDataURL()
  }
  // A short curved line in each cross-section, lit, in the colour.
  function sectionThumbs(color) {
    const out = {}
    if (!kit()) return out
    // (a gentle S lying on a table, seen from a little above: a strap shows its thin edge)
    const path = Array.from({ length: 17 }, (_, i) => { const u = i / 16; return [-1.6 + 3.2 * u, 0, 0.45 * Math.sin(u * Math.PI * 2)] })
    const c = new THREE.Color(color), shade = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.06 ? '#8a8a8a' : color   // (a near-black line reads as a shape in grey)
    for (const [k] of SECTION_LIST) {
      const id = `section|${k}|${shade}`
      if (!thumbCache.has(id)) {
        const geo = tubeGeometry({ pts: path, r: path.map(() => 0.3), profile: k, up: [0, 1, 0] })
        thumbCache.set(id, kitShot(geo, { color: shade, finish: 'satin' }, [0, 1.9, 4.6], [192, 96]))
        geo.dispose()
      }
      out[k] = thumbCache.get(id)
    }
    return out
  }
  function finishThumbs(color) {
    const out = {}
    if (!kit()) return out
    ballGeo ??= new THREE.SphereGeometry(1, 48, 32)
    for (const k of Object.keys(FINISHES)) {
      const c = METALS[k]?.color || color, id = `${k}|${c}`
      if (!thumbCache.has(id)) thumbCache.set(id, kitShot(ballGeo, { color: c, finish: k }))
      out[k] = thumbCache.get(id)
    }
    return out
  }

  // For automated checks.
  window.drampt3d = { descs: () => descs, settings: () => settings, objects, select, selected: () => selected.slice(), setTool, setView, addPrimitive, addDressForm,
    addFromDrawing, addLight, draw: () => draw, tool: () => tool, THREE, addLoft, undo, redo, frame, toGlb, renderer, scene, camera: () => camera, gizmo,
    edit: () => edit, cameraTools: () => cameraTools, highlight: () => highlight, pieceAt, lineAt, controls,
    mirrorCentres: id => { updateMirrors(); return (mirrors.get(id)?.copies || []).map(c => { c.updateMatrixWorld(true); return new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3()).toArray().map(round1) }) },
    symPlanesShown: () => { refreshSymPlanes(); return ['x', 'y', 'z'].filter(a => planeParts[a].holder.visible) }, piecesIn, cut, paste, copySelection, clip: () => clip, peeking: () => !!peeking, addCamera, addModel, exportFile, importFile, relief, groupSelected, rebuildAll, commit, history: () => ({ undo: undoStack.length, redo: redoStack.length }), isolate: id => isolate(descs.find(d => d.id === id)), moveToFolder }

  return { show, hide, resize, renderTools, renderOptions, keydown, keyup, setColor, pasteImage, toPngBlob, toSvg, toGlb, hasContent, placeFrame,
    cleanse, bringBackCleansed, hasCleansed, get cleansing() { return cleansing }, undo, redo, panelTarget, panelSpec, toolPanelKey, adjust, keyJobs,
    exportFile, importPicker, copySelection, paste, pasteCancel, selectAll,
    history: () => ({ undo: undoStack.length, redo: redoStack.length }) }
}
