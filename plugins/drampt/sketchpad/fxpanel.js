// drampt Effects panel: what the effects go on (the brush, the selection, or the layer),
// presets (and your own, saved in this browser), and one row per effect that opens to its
// settings. Adjust shows when a pasted picture is selected.
//
// ctx: { brush(): { label, list }, setBrush(list),
//        selection(): [items], selectionFx(): list, setSelection(list, final),
//        layer(): { label, list } | null, setLayer(list, final),
//        picture(): raster | null, setAdjust(adjust, final), ink(): css, say(text) }

import * as fx from './fx.js'

const SAVED_KEY = 'drampt.fx.saved'
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

export function setupFxPanel(el, ctx) {
  let target = 'brush', open = null, lastCount = 0, saving = false

  const saved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') } catch (_) { return [] } }
  const keep = list => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)) } catch (_) { /* full or blocked */ } }

  const current = () => target === 'brush' ? fx.copyFx(ctx.brush().list)
    : target === 'selection' ? fx.copyFx(ctx.selectionFx()) : fx.copyFx(ctx.layer()?.list)
  function apply(list, final) {
    if (target === 'brush') ctx.setBrush(list)
    else if (target === 'selection') ctx.setSelection(list, final)
    else ctx.setLayer(list, final)
    if (final) render()
  }
  const types = () => (target === 'layer' ? fx.LAYER_TYPES : fx.ORDER)

  function control(entry, [key, label, a, b, unit, step], list, idx) {
    const id = `fx-${idx}-${key}`
    if (a === 'color') {
      const inkable = key === 'color' && entry.type !== 'shadow' && target !== 'layer'
      const value = entry[key] || ctx.ink()
      const row = document.createElement('label'); row.className = 'fx-prop'; row.htmlFor = id
      row.innerHTML = `<span>${label}</span><input type="color" id="${id}" value="${fx.hexOf(value)}">` +
        (inkable ? `<button type="button" class="mini" id="${id}-ink" aria-pressed="${entry[key] == null}" title="Use the stroke's own colour">Ink</button>` : '')
      const input = row.querySelector('input')
      input.addEventListener('input', () => { entry[key] = input.value; apply(list, false) })
      input.addEventListener('change', () => { entry[key] = input.value; apply(list, true) })
      row.querySelector('.mini')?.addEventListener('click', ev => { ev.preventDefault(); entry[key] = entry[key] == null ? ctx.ink() : null; apply(list, true) })
      return row
    }
    if (Array.isArray(a)) {
      const row = document.createElement('label'); row.className = 'fx-prop'; row.htmlFor = id
      row.innerHTML = `<span>${label}</span><select id="${id}">${a.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>`
      const sel = row.querySelector('select'); sel.value = entry[key]
      sel.addEventListener('change', () => { entry[key] = sel.value; apply(list, true); sel.blur() })
      return row
    }
    const row = document.createElement('label'); row.className = 'fx-prop'; row.htmlFor = id
    row.innerHTML = `<span>${label}</span><input type="range" id="${id}" min="${a}" max="${b}" step="${step || 1}" value="${entry[key]}"><span class="val">${entry[key]}${unit}</span>`
    const input = row.querySelector('input'), val = row.querySelector('.val')
    input.addEventListener('input', () => { entry[key] = Number(input.value); val.textContent = `${input.value}${unit}`; apply(list, false) })
    input.addEventListener('change', () => { entry[key] = Number(input.value); apply(list, true) })
    return row
  }

  function render() {
    // the target follows the selection: picking something shows its effects
    const count = ctx.selection().length
    if (count && !lastCount) target = 'selection'
    if (!count && target === 'selection') target = 'brush'
    if (target === 'layer' && !ctx.layer()) target = 'brush'
    lastCount = count
    const list = current(), brush = ctx.brush(), layer = ctx.layer()
    el.innerHTML = ''
    const add = html => { el.insertAdjacentHTML('beforeend', html); return el.lastElementChild }

    const seg = add(`<div class="seg fx-targets" role="group" aria-label="Effects go on">
      <button id="fx-target-brush" title="Every new stroke with this brush">Brush</button>
      <button id="fx-target-selection" title="What Move or Direct Selection has picked">Selection${count ? ` ${count}` : ''}</button>
      <button id="fx-target-layer" title="The whole layer, as one piece (shadow and glow)">Layer</button></div>`)
    add(`<p class="fx-on" id="fx-on">${target === 'brush' ? `Every new stroke with <b>${esc(brush.label)}</b>`
      : target === 'selection' ? `The <b>${count === 1 ? (ctx.picture() ? 'picked picture' : 'picked stroke') : `${count} picked items`}</b>`
      : `All of <b>${esc(layer.label)}</b>, as one piece`}</p>`)
    for (const [t, b] of [['brush', 0], ['selection', 1], ['layer', 2]]) {
      const btn = seg.children[b]
      btn.setAttribute('aria-pressed', String(target === t))
      if ((t === 'selection' && !count) || (t === 'layer' && !layer)) btn.disabled = true
      btn.addEventListener('click', () => { target = t; open = null; render() })
    }

    // presets: built in, then yours; Clear; ＋ Save
    const presets = add('<div class="fx-presets"></div>')
    const choose = (name, preset) => {
      let next = fx.copyFx(preset)
      if (target === 'layer') next = next.filter(e => fx.LAYER_TYPES.includes(e.type))
      if (!next.length) { ctx.say(`${name} has no shadow or glow, so it can't go on a layer.`); return }
      apply(next, true); ctx.say(`${name} on the ${target === 'brush' ? 'brush' : target}.`)
    }
    for (const p of fx.FX_PRESETS) {
      const b = document.createElement('button'); b.className = 'chip'; b.id = `fx-preset-${p.id}`; b.textContent = p.name
      b.addEventListener('click', () => choose(p.name, p.fx)); presets.appendChild(b)
    }
    saved().forEach((p, i) => {
      const b = document.createElement('button'); b.className = 'chip mine'; b.textContent = p.name
      b.title = `${p.name} (yours). Alt-click to remove it.`
      b.addEventListener('click', ev => {
        if (ev.altKey) { const all = saved(); all.splice(i, 1); keep(all); render(); ctx.say(`${p.name} removed.`); return }
        choose(p.name, p.fx)
      })
      presets.appendChild(b)
    })
    const clear = document.createElement('button'); clear.className = 'chip'; clear.id = 'fx-clear'; clear.textContent = 'None'
    clear.title = 'Take every effect off'; clear.disabled = !list.length
    clear.addEventListener('click', () => apply([], true)); presets.appendChild(clear)
    if (saving) {
      const box = document.createElement('input'); box.id = 'fx-save-name'; box.placeholder = 'Name'; box.maxLength = 24
      box.setAttribute('aria-label', 'Name for these effects')
      const done = ok => {
        saving = false
        const name = box.value.trim()
        if (ok && name) { keep([...saved().filter(p => p.name !== name), { name, fx: fx.copyFx(list) }]); ctx.say(`${name} saved. It's in the presets in this browser.`) }
        render()
      }
      box.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); ev.stopPropagation() })
      box.addEventListener('blur', () => done(true))
      presets.appendChild(box); setTimeout(() => box.focus(), 0)
    } else {
      const save = document.createElement('button'); save.className = 'chip'; save.id = 'fx-save'; save.textContent = '＋ Save'
      save.title = 'Keep these effects as a preset of your own'; save.disabled = !fx.activeFx(list).length
      save.addEventListener('click', () => { saving = true; render() }); presets.appendChild(save)
    }

    // one row per effect (two glows show as two rows)
    const ul = add('<ul class="fx-list"></ul>')
    for (const type of types()) {
      const spec = fx.EFFECTS[type]
      const at = list.map((e, i) => (e.type === type ? i : -1)).filter(i => i >= 0)
      const rows = at.length ? at : [-1]
      rows.forEach((idx, n) => {
        const entry = idx >= 0 ? list[idx] : null
        const key = `${type}:${n}`, isOpen = open === key && entry
        const li = document.createElement('li'); li.className = `fx-row${isOpen ? ' open' : ''}`
        li.innerHTML = `<div class="fx-head"><label><input type="checkbox" id="fx-${type}-${n}" ${entry && entry.on !== false ? 'checked' : ''}> ${spec.label}${n ? ` ${n + 1}` : ''}</label>
          ${entry && ['shadow', 'glow', 'echo'].includes(type) && n === rows.length - 1 ? `<button class="mini" id="fx-${type}-more" title="Another ${spec.label.toLowerCase()} on top">＋</button>` : ''}
          ${entry && n ? `<button class="mini" id="fx-${type}-${n}-remove" title="Remove this one">×</button>` : ''}
          ${entry ? `<button class="twisty" id="fx-${type}-${n}-open" aria-expanded="${!!isOpen}" title="Settings">${isOpen ? '▾' : '▸'}</button>` : ''}</div>`
        li.querySelector('input').addEventListener('change', ev => {
          if (entry) entry.on = ev.target.checked
          else { list.push(fx.effect(type)); open = key }
          apply(list, true)
        })
        li.querySelector(`#fx-${type}-more`)?.addEventListener('click', () => { list.splice(idx + 1, 0, fx.effect(type)); open = `${type}:${n + 1}`; apply(list, true) })
        li.querySelector(`#fx-${type}-${n}-remove`)?.addEventListener('click', () => { list.splice(idx, 1); open = null; apply(list, true) })
        li.querySelector('.twisty')?.addEventListener('click', () => { open = isOpen ? null : key; render() })
        if (isOpen) {
          const box = document.createElement('div'); box.className = 'fx-controls'
          for (const c of spec.controls) {
            if (c[0] === 'angle' && type === 'echo' && entry.dir !== 'angle') continue
            if (c[0] === 'light' && entry.tone === 'ink') continue
            box.appendChild(control(entry, c, list, `${type}${n}`))
          }
          li.appendChild(box)
        }
        ul.appendChild(li)
      })
    }
    if (target === 'brush' && fx.activeFx(list).length) add('<p class="fx-note">Shift+[ and Shift+] change the first effect\'s main amount.</p>')
    if (target === 'layer') add('<p class="fx-note">A layer\'s shadow and glow are made of everything on it, as one piece.</p>')
    if (target === 'selection' && !count) add('<p class="fx-note">Pick strokes with Move (V) to put effects on them.</p>')

    // Adjust: a selected picture
    const pic = ctx.picture()
    if (pic) {
      const adj = { ...(pic.data.adjust || {}) }
      const box = add('<div class="fx-adjust"><h3>Adjust picture</h3></div>')
      for (const [key, label, min, max] of fx.ADJUST) {
        const row = document.createElement('label'); row.className = 'fx-prop'; row.htmlFor = `fx-adjust-${key}`
        row.innerHTML = `<span>${label}</span><input type="range" id="fx-adjust-${key}" min="${min}" max="${max}" value="${adj[key] || 0}"><span class="val">${adj[key] || 0}</span>`
        const input = row.querySelector('input'), val = row.querySelector('.val')
        input.addEventListener('input', () => { adj[key] = Number(input.value); val.textContent = input.value; ctx.setAdjust(adj, false) })
        input.addEventListener('change', () => ctx.setAdjust(adj, true))
        box.appendChild(row)
      }
      const buttons = document.createElement('div'); buttons.className = 'fx-buttons'
      buttons.innerHTML = `<button class="text" id="fx-adjust-bw" aria-pressed="${!!adj.bw}">Black &amp; white</button><button class="text" id="fx-adjust-reset">Reset</button>`
      buttons.querySelector('#fx-adjust-bw').addEventListener('click', () => { adj.bw = !adj.bw; ctx.setAdjust(adj, true); render() })
      buttons.querySelector('#fx-adjust-reset').addEventListener('click', () => { ctx.setAdjust({}, true); render() })
      box.appendChild(buttons)
    }
  }

  // Opening the panel: the selection's effects if something is picked, else the brush's.
  function show() { target = ctx.selection().length ? 'selection' : 'brush'; open = null; render() }

  return { render, show, get target() { return target }, set target(t) { target = t } }
}
