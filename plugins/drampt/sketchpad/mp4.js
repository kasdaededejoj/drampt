// drampt video: frames in, an MP4 file out.
//
// The browser's own video encoder (WebCodecs) compresses each frame: H.264 where the
// browser has it, else VP9. This file writes the MP4 container around those frames:
// one video track, every sample in one chunk, the index ("moov") before the data so
// players can start at once. No libraries. Where the browser has no WebCodecs encoder,
// recordLive() records the canvas in real time as WebM instead (MediaRecorder).

const text = s => new TextEncoder().encode(s)
const u8 = v => Uint8Array.of(v)
const u16 = v => Uint8Array.of(v >> 8 & 255, v & 255)
const u32 = v => Uint8Array.of(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255)
const zeros = n => new Uint8Array(n)
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const box = (type, ...parts) => { const body = concat(parts); return concat([u32(8 + body.length), text(type), body]) }
const fullBox = (type, version, flags, ...parts) => box(type, u8(version), u8(flags >> 16 & 255), u16(flags & 0xffff), ...parts)
const MATRIX = concat([0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].map(u32))

// The whole file: ftyp, moov (the index), mdat (the frames). Returns Blob parts.
// samples: [{ data: Uint8Array, key: boolean }]; kind 'avc' (description = avcC) or 'vp9'.
export function mp4Parts({ width, height, fps, kind, description, samples, level = 40 }) {
  const delta = 1000, timescale = fps * delta, n = samples.length
  const ms = Math.round(n / fps * 1000)
  const ftyp = box('ftyp', text('isom'), u32(512), text('isom'), text('iso2'), text(kind === 'avc' ? 'avc1' : 'vp09'), text('mp41'))
  const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean)
  const moov = offset => {
    const config = kind === 'avc' ? box('avcC', description)
      : fullBox('vpcC', 1, 0, u8(0), u8(level), u8(0x82), u8(1), u8(1), u8(1), u16(0))   // profile 0, 8-bit 4:2:0, BT.709
    const entry = box(kind === 'avc' ? 'avc1' : 'vp09', zeros(6), u16(1), zeros(16), u16(width), u16(height),
      u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(0x18), u16(0xffff), config)
    const stbl = box('stbl',
      fullBox('stsd', 0, 0, u32(1), entry),
      fullBox('stts', 0, 0, u32(1), u32(n), u32(delta)),
      fullBox('stss', 0, 0, u32(keys.length), ...keys.map(u32)),
      fullBox('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
      fullBox('stsz', 0, 0, u32(0), u32(n), ...samples.map(s => u32(s.data.length))),
      fullBox('stco', 0, 0, u32(1), u32(offset)))
    const minf = box('minf', fullBox('vmhd', 0, 1, zeros(8)), box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))), stbl)
    const mdia = box('mdia',
      fullBox('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(n * delta), u16(0x55c4), u16(0)),
      fullBox('hdlr', 0, 0, u32(0), text('vide'), zeros(12), text('VideoHandler\0')),
      minf)
    const tkhd = fullBox('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX,
      u32(width * 65536), u32(height * 65536))
    const mvhd = fullBox('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2))
    return box('moov', mvhd, box('trak', tkhd, mdia))
  }
  const index = moov(ftyp.length + moov(0).length + 8)   // the frames start right after the index (same length either way)
  const dataSize = samples.reduce((t, s) => t + s.data.length, 0)
  return [ftyp, index, concat([u32(8 + dataSize), text('mdat')]), ...samples.map(s => s.data)]
}

// An encoder that takes canvases one frame at a time. Resolves to null if this browser
// can't encode video (then use recordLive).
export async function createVideoWriter({ width, height, fps, bitrate }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null
  const level = width * height > 1280 * 720 ? 40 : 31
  const options = [
    { codec: 'avc1.640028', kind: 'avc' }, { codec: 'avc1.4d0028', kind: 'avc' }, { codec: 'avc1.42002a', kind: 'avc' },
    { codec: `vp09.00.${level}.08`, kind: 'vp9' },
  ]
  let chosen = null
  for (const o of options) {
    const config = { codec: o.codec, width, height, framerate: fps, bitrate: bitrate || Math.round(width * height * fps * 0.2),
      ...(o.kind === 'avc' ? { avc: { format: 'avc' } } : {}) }
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) { chosen = { ...o, config }; break } } catch (_) { /* try the next */ }
  }
  if (!chosen) return null
  const samples = []
  let description = null, failure = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data)
      samples.push({ data, key: chunk.type === 'key' })
      const d = meta?.decoderConfig?.description
      if (d && !description) description = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d)
    },
    error: e => { failure = e },
  })
  encoder.configure(chosen.config)
  return {
    codec: chosen.codec,
    async add(canvas, i) {
      if (failure) throw failure
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) })
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      frame.close()
      while (encoder.encodeQueueSize > 2) await new Promise(r => setTimeout(r, 4))
    },
    async finish() {
      await encoder.flush(); encoder.close()
      if (failure) throw failure
      if (chosen.kind === 'avc' && !description) throw new Error('no H.264 configuration from the encoder')
      return { blob: new Blob(mp4Parts({ width, height, fps, kind: chosen.kind, description, samples, level }), { type: 'video/mp4' }), ext: 'mp4' }
    },
    cancel() { try { encoder.close() } catch (_) { /* closed */ } },
  }
}

// The fallback: record a canvas live as WebM while `play(frameIndex)` draws each frame on time.
export async function recordLive(canvas, { fps, frames, play, shouldStop }) {
  const stream = canvas.captureStream(fps)
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 })
  const parts = []
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
  const done = new Promise(r => { rec.onstop = r })
  rec.start()
  const start = performance.now()
  for (let i = 0; i < frames && !shouldStop(); i++) {
    await play(i)
    const due = start + (i + 1) * 1000 / fps - performance.now()
    if (due > 0) await new Promise(r => setTimeout(r, due))
  }
  rec.stop(); await done
  stream.getTracks().forEach(t => t.stop())
  return { blob: new Blob(parts, { type: 'video/webm' }), ext: 'webm' }
}
