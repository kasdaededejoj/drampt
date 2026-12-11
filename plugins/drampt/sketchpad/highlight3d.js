// drampt 3D: highlighting. Selected pieces get a solid outline in the accent colour; the piece
// under the pointer (Select, Move, Rotate, Scale) gets a faint one, and so do the pieces a drag
// box would take. The outline is the piece drawn again from behind, pushed out a few screen
// pixels along its smoothed normals, so it shows round the edge and is hidden where something
// stands in front. Lights, cameras and flat planes, which have no inside, keep a box.
//
// The highlighter keeps ids, not meshes: when a piece is rebuilt (a slider, Undo) its outline
// follows on the next frame.

import * as THREE from 'three'

const VERT = `
attribute vec3 outlineNormal;
uniform float width;
uniform vec2 resolution;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * outlineNormal);
  vec2 dir = (projectionMatrix * vec4(n, 0.0)).xy;
  float l = length(dir);
  if (l > 1e-6) clip.xy += dir / l * width * 2.0 / resolution * clip.w;
  gl_Position = clip;
}`
const FRAG = `
uniform vec3 color;
uniform float opacity;
void main() { gl_FragColor = vec4(color, opacity); }`

function outlineMaterial(color, width, opacity) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: opacity }, width: { value: width }, resolution: { value: new THREE.Vector2(1, 1) } },
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthWrite: false,
  })
}

// Normals averaged over points at the same place, so a box's corners don't split the outline.
// Kept on the geometry (an attribute), worked out once.
export function addOutlineNormals(geo) {
  if (geo.attributes.outlineNormal) return geo
  if (!geo.attributes.normal) geo.computeVertexNormals()
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count
  const sums = new Map(), keys = new Array(n)
  const q = v => Math.round(v * 1000)
  for (let i = 0; i < n; i++) {
    const k = `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))}`
    keys[i] = k
    const s = sums.get(k)
    if (s) { s[0] += nor.getX(i); s[1] += nor.getY(i); s[2] += nor.getZ(i) } else sums.set(k, [nor.getX(i), nor.getY(i), nor.getZ(i)])
  }
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const s = sums.get(keys[i]), l = Math.hypot(s[0], s[1], s[2]) || 1
    out[i * 3] = s[0] / l; out[i * 3 + 1] = s[1] / l; out[i * 3 + 2] = s[2] / l
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3))
  return geo
}

const visibleInScene = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true }

// `objectOf(id)` → the piece's Object3D; `boxed(id)` → true for pieces that keep a box.
export function createHighlighter({ group, objectOf, boxed, color, size }) {
  const mats = { sel: outlineMaterial(color, 2.6, 1), hover: outlineMaterial(color, 2, 0.45) }
  const entries = new Map()     // id → { kind, obj, parts: [[mesh, outline]] | box }
  let sel = [], hover = []

  function clear(id) {
    const e = entries.get(id); if (!e) return
    if (e.box) group.remove(e.box)
    for (const [, line] of e.parts || []) group.remove(line)
    entries.delete(id)
  }
  function make(id, kind) {
    const obj = objectOf(id); if (!obj) return null
    const e = { kind, obj }
    if (boxed(id)) {
      e.box = new THREE.BoxHelper(obj, color)
      if (kind === 'hover') { e.box.material.transparent = true; e.box.material.opacity = 0.45 }
      group.add(e.box)
    } else {
      e.parts = []
      obj.traverse(m => {
        if (!m.isMesh || !m.geometry?.attributes?.position || m.userData.noOutline) return
        addOutlineNormals(m.geometry)
        const line = new THREE.Mesh(m.geometry, mats[kind])
        line.matrixAutoUpdate = false; line.renderOrder = 2; line.raycast = () => {}
        group.add(line); e.parts.push([m, line])
      })
    }
    entries.set(id, e)
    return e
  }
  // Selected wins over hover; a piece in neither loses its outline.
  function refresh() {
    const want = new Map()
    for (const id of hover) want.set(id, 'hover')
    for (const id of sel) want.set(id, 'sel')
    for (const id of [...entries.keys()]) { const e = entries.get(id); if (want.get(id) !== e.kind || objectOf(id) !== e.obj) clear(id) }
    for (const [id, kind] of want) if (!entries.has(id)) make(id, kind)
  }
  // Each frame: follow rebuilt pieces, moved pieces and the view size.
  function sync() {
    refresh()
    const [w, h] = size()
    for (const m of Object.values(mats)) m.uniforms.resolution.value.set(w || 1, h || 1)
    for (const e of entries.values()) {
      if (e.box) { e.box.setFromObject(e.obj); e.box.visible = visibleInScene(e.obj); continue }
      for (const [m, line] of e.parts) {
        if (line.geometry !== m.geometry) { addOutlineNormals(m.geometry); line.geometry = m.geometry }
        line.matrix.copy(m.matrixWorld); line.matrixWorld.copy(m.matrixWorld)
        line.visible = visibleInScene(m)
      }
    }
  }
  return {
    select(ids) { sel = ids.slice(); refresh() },
    hover(ids) { const next = (ids || []).filter(Boolean); if (next.join() === hover.join()) return false; hover = next; refresh(); return true },
    get hovered() { return hover.slice() },
    sync,
    clearAll() { for (const id of [...entries.keys()]) clear(id); sel = []; hover = [] },
  }
}
