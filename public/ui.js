import { opt, save, bindings, rebind, best } from './save.js'
import { volume } from './audio.js'
export const $ = (id) => document.getElementById(id)
// All settings labels and status messages are kept outside the simulation.
const labels = {
  quality: 'Quality',
  scale: 'Resolution',
  cap: 'FPS cap',
  particles: 'Particles',
  shake: 'Screen shake',
  palette: 'Color-blind palette',
  motion: 'Reduced motion',
  flash: 'Reduced flashing',
  contrast: 'High contrast',
  volume: 'Master volume',
  music: 'Music volume',
  mute: 'Mute',
}
const options = { quality: ['Auto', 'High', 'Medium', 'Low'], cap: ['Display', '60', '90', '120'] }
const actions = ['Steer left', 'Steer right', 'Flip', 'Rotate left', 'Rotate right']
const hazards = [
  '',
  'Laser barrier',
  'Sweeping laser',
  'Pulse gate',
  'Moving block',
  'Deck breach',
  'Saw blade',
  'Electric arc',
]
const buttons = []
let capture = -1,
  previousScore = -1,
  previousDistance = -1,
  previousCells = -1,
  previousCombo = -1,
  lastPower = -1
function updateKeys() {
  buttons.forEach(
    (b, i) => (b.textContent = capture === i ? 'Press a key' : bindings[i].replace('Key', '')),
  )
}
export function captureKey(c) {
  if (capture < 0) return false
  if (c === 'Escape' || rebind(capture, c)) capture = -1
  updateKeys()
  return true
}
export function configure(change) {
  for (const k of Object.keys(labels)) {
    const label = document.createElement('label'),
      input = document.createElement(options[k] ? 'select' : 'input')
    label.textContent = labels[k]
    input.id = 'setting-' + k
    if (options[k]) for (const v of options[k]) input.add(new Option(v, v))
    else if (typeof opt[k] === 'boolean') {
      input.type = 'checkbox'
      input.checked = opt[k]
    } else {
      input.type = 'range'
      input.min = k === 'scale' ? 0.5 : 0
      input.max = 1
      input.step = 0.05
    }
    input.value = opt[k]
    input.oninput = () => {
      opt[k] = options[k] ? input.value : input.type === 'checkbox' ? input.checked : +input.value
      save()
      apply()
      change()
    }
    label.append(input)
    $('fields').append(label)
  }
  actions.forEach((a, i) => {
    const l = document.createElement('label'),
      b = document.createElement('button')
    l.textContent = a
    l.append(b)
    buttons.push(b)
    $('keys').append(l)
    b.onclick = () => {
      capture = i
      updateKeys()
    }
  })
  $('sound').onclick = () => {
    opt.mute = !opt.mute
    $('setting-mute').checked = opt.mute
    save()
    apply()
  }
  updateKeys()
  apply()
}
function apply() {
  document.body.classList.toggle('contrast', opt.contrast)
  $('sound').classList.toggle('muted', opt.mute)
  volume()
  $('best').textContent = best.toLocaleString()
}
export function show(state) {
  $('menu').hidden = state !== 'menu' && state !== 'loading'
  $('start').disabled = state === 'loading'
  $('hud').hidden = state !== 'play' && state !== 'count'
  $('count').hidden = state !== 'count'
  $('pausePanel').hidden = state !== 'pause'
  $('settings').hidden = state !== 'settings'
  $('over').hidden = state !== 'over'
  $('best').textContent = best.toLocaleString()
  if (state !== 'settings') {
    capture = -1
    updateKeys()
  }
  document.activeElement?.blur()
}
// Change existing text nodes rather than replacing DOM subtrees in play.
const points = $('points').firstChild,
  meters = $('meters').firstChild,
  cells = $('cells').firstChild
const numerals = Array.from({ length: 10000 }, (_, i) => String(i))
function display(node, value) {
  node.data = numerals[value] ?? String(value)
}
const coach = $('coach')
export function hud(g) {
  const warn = g.dist > 3700 && g.dist < 7000 && g.side === 0 && Math.abs(g.lane) < 225
  if (coach.hidden === warn) coach.hidden = !warn
  if (previousScore !== g.score) display(points, (previousScore = g.score))
  const distance = Math.floor(g.dist / 100)
  if (previousDistance !== distance) display(meters, (previousDistance = distance))
  if (previousCells !== g.cells) display(cells, (previousCells = g.cells))
  if (previousCombo !== g.combo) {
    previousCombo = g.combo
    $('combo').textContent = '×' + g.combo
  }
  const power = g.shield + 2 * Math.ceil(g.slow / 60) + 20 * Math.ceil(g.magnet / 60)
  if (lastPower !== power) {
    lastPower = power
    $('power').textContent =
      (g.shield ? 'SHIELD   ' : '') +
      (g.magnet ? ' MAGNET ' + Math.ceil(g.magnet / 60) + 's ' : '') +
      (g.slow ? ' SLOW ' + Math.ceil(g.slow / 60) + 's' : '')
  }
}
export function results(g) {
  $('cause').textContent = hazards[g.cause]
  $('results').replaceChildren()
  for (const [name, value] of Object.entries({
    Score: g.score,
    Distance: Math.floor(g.dist / 100) + ' m',
    'Best combo': '×' + g.best,
    Cells: g.cells,
    'Local best · unverified': best,
  })) {
    const row = document.createElement('div'),
      b = document.createElement('b')
    row.textContent = name
    b.textContent = value
    row.append(b)
    $('results').append(row)
  }
  $('status').textContent = 'Checking replay…'
}
