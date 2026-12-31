// drampt 3D sets: places to stage the work for pictures and video.
//
// Studio cove, Runway, Concrete, White cube and Void, each built here from plain
// geometry and canvas textures (nothing is downloaded). A set brings its own lights,
// background and fog, and a matching room for reflections, so metal reflects the set
// it stands in. The set isn't an object: it can't be selected, moved or exported.
// Units: 1 = 1 cm; the floor is y = 0; the camera usually looks along −z.

import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

export const SETS = { none: 'None (floor and grid)', cove: 'Studio cove', runway: 'Runway', concrete: 'Concrete', cube: 'White cube', void: 'Void' }
export const MOODS = { soft: 'Soft', hard: 'Hard', dusk: 'Dusk' }

// A set's dials: colour, fog (0–100), floor shine (0–100; not on the cove's curved floor), light mood.
export function setDefaults(name) {
  return {
    name,
    color: { cove: '#ecebe7', runway: '#1b1b1d', concrete: '#9a9893', cube: '#f3f2ef', void: '#0a0a0b' }[name] || '#e9e8e4',
    fog: { void: 45, runway: 25, concrete: 10 }[name] || 0,
    shine: { void: 40, runway: 30 }[name] || 0,
    mood: name === 'void' || name === 'runway' ? 'hard' : 'soft',
  }
}

const shadowed = (light, radius, size = 2048) => {
  light.castShadow = true
  light.shadow.mapSize.set(size, size)
  light.shadow.radius = radius
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 1.2   // (cm) keeps curved bodies free of shadow banding
  return light
}

// A strip swept along x from a profile of [z, y] points (the cove's floor-into-wall curve).
function sweep(profile, width) {
  const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = []
  const n = profile.length
  for (const x of [-width / 2, width / 2]) profile.forEach(([z, y], i) => { pos.push(x, y, z); uv.push(x > 0 ? 1 : 0, i / (n - 1)) })
  for (let i = 0; i < n - 1; i++) idx.push(i, i + 1, n + i, i + 1, n + i + 1, n + i)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// Poured concrete, drawn on a canvas: blotches, fine grain and a few form seams.
let concreteTexture = null
function concrete() {
  if (concreteTexture) return concreteTexture
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')
  g.fillStyle = '#8f8c87'; g.fillRect(0, 0, 512, 512)
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = 20 + rnd() * 90, dark = rnd() < 0.5
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, dark ? 'rgba(40,38,35,0.10)' : 'rgba(255,255,250,0.08)'); grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad; g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  const img = g.getImageData(0, 0, 512, 512)
  for (let i = 0; i < img.data.length; i += 4) { const v = (rnd() - 0.5) * 22; img.data[i] += v; img.data[i + 1] += v; img.data[i + 2] += v }
  g.putImageData(img, 0, 0)
  g.strokeStyle = 'rgba(30,28,26,0.35)'; g.lineWidth = 1.2
  for (const y of [0.5, 256.5]) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke() }
  for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(25,24,22,0.45)'; g.beginPath(); g.arc(rnd() * 512, (rnd() < 0.5 ? 64 : 192) + rnd() * 4, 2.5, 0, Math.PI * 2); g.fill() }   // tie holes
  concreteTexture = new THREE.CanvasTexture(c)
  concreteTexture.colorSpace = THREE.SRGBColorSpace
  concreteTexture.wrapS = concreteTexture.wrapT = THREE.RepeatWrapping
  return concreteTexture
}

// The room metal sees: a big box in the set's colour with bright panels where its lights are.
function reflectionRoom(color, panels) {
  const room = new THREE.Scene()
  room.add(new THREE.Mesh(new THREE.BoxGeometry(2000, 1000, 2000), new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })))
  for (const [x, y, z, w, h, k] of panels) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }))
    p.position.set(x, y, z); p.lookAt(0, 100, 0); room.add(p)
  }
  return room
}

// Builds a set. Returns { group, background, fog, envRoom } (group holds geometry and lights).
export function buildSet(s, { renderer } = {}) {
  const group = new THREE.Group(), color = new THREE.Color(s.color)
  group.name = 'set'
  const mood = s.mood || 'soft', soft = mood === 'soft', dusk = mood === 'dusk'
  const key = dusk ? 0xffc08a : 0xffffff, fill = dusk ? 0x8aa6ff : 0xffffff
  const surface = (c, rough = 0.9, map = null) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0, map })
  const add = (geo, mat, pos = [0, 0, 0], rot = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true; group.add(m); return m
  }
  // The floor; with Shine, a mirror just under it shows through.
  const floor = (w, d, mat, at = [0, 0, 0]) => {
    const shine = (s.shine || 0) / 100
    if (shine > 0 && renderer) {
      const ratio = Math.min(1.5, renderer.getPixelRatio())
      const mirror = new Reflector(new THREE.PlaneGeometry(w, d), { clipBias: 0.003, color: new THREE.Color(0x8a8a8a),
        textureWidth: 1024 * ratio, textureHeight: 1024 * ratio })
      mirror.position.set(at[0], -0.15, at[2]); mirror.rotation.x = -Math.PI / 2
      group.add(mirror)
      mat.transparent = true; mat.opacity = 1 - shine * 0.75
    }
    return add(new THREE.PlaneGeometry(w, d), mat, at, [-Math.PI / 2, 0, 0])
  }
  const light = l => { group.add(l); if (l.target) group.add(l.target); return l }
  let background = color.clone(), fog = null, panels = []

  if (s.name === 'cove') {
    // floor from the front (z 500) to the curve, a quarter circle (r 120) up into the back wall
    const r = 120, back = -260, profile = []
    for (let z = 500; z > back + r; z -= 50) profile.push([z, 0])
    for (let a = 0; a <= 90; a += 6) { const t = a * Math.PI / 180; profile.push([back + r - Math.sin(t) * r, r - Math.cos(t) * r]) }
    profile.push([back, 600])
    add(sweep(profile, 1400), surface(color, 0.95))   // (a curved floor: Shine doesn't apply to the cove)
    const k = light(shadowed(new THREE.DirectionalLight(key, soft ? 1.6 : 2.4), soft ? 10 : 2))
    k.position.set(220, 360, 300); k.target.position.set(0, 80, 0)
    Object.assign(k.shadow.camera, { left: -300, right: 300, top: 360, bottom: -120, near: 1, far: 1600 })
    light(new THREE.HemisphereLight(0xffffff, color, soft ? 1.1 : 0.6))
    background = color.clone().multiplyScalar(0.96)
    panels = [[250, 380, 320, 300, 200, 4], [-300, 250, 200, 200, 300, soft ? 1.6 : 0.6]]
  }

  if (s.name === 'runway') {
    floor(320, 1600, surface(new THREE.Color('#2a2a2c'), 0.35), [0, 0, -300])
    add(new THREE.PlaneGeometry(2400, 1600), surface(color.clone().multiplyScalar(0.6), 1), [0, -0.4, -300], [-Math.PI / 2, 0, 0])
    for (const x of [-500, 500]) add(new THREE.PlaneGeometry(1600, 700), surface(color, 1), [x, 350, -300], [0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0])
    for (let z = 300; z >= -900; z -= 300) {
      const spot = light(new THREE.SpotLight(key, soft ? 160000 : 260000, 0, 0.42, soft ? 0.7 : 0.35, 1.6))
      spot.position.set(0, 520, z); spot.target.position.set(0, 0, z - 40)
      if (z === 0 || z === 300) shadowed(spot, soft ? 6 : 2, 1024)
    }
    light(new THREE.HemisphereLight(fill, 0x000000, 0.25))
    const front = light(new THREE.DirectionalLight(key, soft ? 0.9 : 0.55))   // from the audience, so faces and fronts read
    front.position.set(0, 260, 900); front.target.position.set(0, 100, 0)
    panels = [[0, 480, 0, 120, 1200, 5], [0, 480, -600, 120, 120, 5], [0, 260, 900, 600, 120, 1.2]]
  }

  if (s.name === 'concrete') {
    const tex = concrete()
    const mat = (repeat, tint) => { const t = tex.clone(); t.repeat.set(...repeat); t.needsUpdate = true; return surface(tint, 0.95, t) }
    floor(1200, 1200, mat([4, 4], color), [0, 0, 100])
    add(new THREE.PlaneGeometry(1200, 600), mat([4, 2], color.clone().multiplyScalar(1.05)), [0, 300, -400])
    add(new THREE.PlaneGeometry(1200, 600), mat([4, 2], color.clone().multiplyScalar(0.95)), [-450, 300, 100], [0, Math.PI / 2, 0])
    const k = light(shadowed(new THREE.DirectionalLight(dusk ? key : 0xdfe8ff, soft ? 1.5 : 2.6), soft ? 8 : 1.5))
    k.position.set(420, 300, 160); k.target.position.set(0, 80, 0)
    Object.assign(k.shadow.camera, { left: -360, right: 360, top: 360, bottom: -160, near: 1, far: 1800 })
    light(new THREE.HemisphereLight(0xcfd6e0, 0x3a3836, soft ? 0.7 : 0.35))
    background = color.clone().multiplyScalar(0.55)
    panels = [[600, 300, 160, 200, 400, 3], [0, 500, 0, 600, 100, 0.6]]
  }

  if (s.name === 'cube') {
    floor(1000, 1000, surface(new THREE.Color('#d9d6cf'), 0.6), [0, 0, 0])
    const wall = surface(color, 0.95), skirting = surface(color.clone().multiplyScalar(0.85), 0.8)
    for (const [pos, rot] of [[[0, 300, -500], [0, 0, 0]], [[-500, 300, 0], [0, Math.PI / 2, 0]], [[500, 300, 0], [0, -Math.PI / 2, 0]]]) {
      add(new THREE.PlaneGeometry(1000, 600), wall, pos, rot)
      const sk = add(new THREE.BoxGeometry(1000, 10, 2), skirting, [pos[0], 5, pos[2]], rot)
      sk.position.add(new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...rot)))
    }
    for (const x of [-200, 0, 200]) for (const z of [-200, 0, 200]) {   // the ceiling light grid
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshBasicMaterial({ color: 0xffffff }))
      panel.position.set(x, 599, z); panel.rotation.x = Math.PI / 2; group.add(panel)
    }
    const k = light(shadowed(new THREE.DirectionalLight(key, soft ? 1.3 : 2.2), soft ? 12 : 2))
    k.position.set(80, 600, 120); k.target.position.set(0, 0, 0)
    Object.assign(k.shadow.camera, { left: -400, right: 400, top: 400, bottom: -400, near: 1, far: 1200 })
    light(new THREE.HemisphereLight(0xffffff, 0xd9d6cf, soft ? 1.2 : 0.7))
    background = color.clone()
    panels = [[0, 480, 0, 600, 600, 3], [0, 300, 900, 900, 400, 1.2]]
  }

  if (s.name === 'void') {
    floor(3000, 3000, surface(color, 0.5), [0, 0, 0])
    const rim = light(shadowed(new THREE.SpotLight(dusk ? 0xffb77a : 0xe8f0ff, soft ? 220000 : 380000, 0, 0.5, soft ? 0.8 : 0.4, 1.6), 3, 1024))
    rim.position.set(-160, 320, -260); rim.target.position.set(0, 90, 0)
    const keyl = light(new THREE.SpotLight(key, soft ? 90000 : 60000, 0, 0.45, 0.9, 1.6))
    keyl.position.set(240, 260, 300); keyl.target.position.set(0, 90, 0)
    background = color.clone()
    panels = [[-200, 300, -300, 80, 300, 6], [260, 260, 320, 120, 120, 1.5]]
  }

  if ((s.fog || 0) > 0) fog = new THREE.FogExp2(background.getHex(), (s.fog / 100) * 0.0016)
  return { group, background, fog, envRoom: reflectionRoom(background.clone().multiplyScalar(s.name === 'void' ? 1 : 0.8), panels) }
}
