import { create, reset, step } from './physics.js'
import { renderer } from './renderer.js'
import { opt, save } from './save.js'
import * as net from './net.js'
import * as input from './input.js'
import * as audio from './audio.js'
import { $, configure, show, captureKey, hud, results } from './ui.js'

const canvas = document.querySelector('canvas'),
  g = create(),
  dt = 1000 / 60
let view
try {
  view = renderer(canvas, opt)
} catch (e) {
  $('error').textContent = e.message
  throw e
}
let state = 'menu',
  back = 'menu',
  session = 0,
  timer = 0,
  clock = 1,
  shake = 0,
  quality = 2
let last = 0,
  budget = 0,
  elapsed = 0,
  frames = 0,
  acc = 0,
  low = 0,
  high = 0,
  displayFPS = false
function resize() {
  view.resize(quality)
}
function qualityChange() {
  quality = opt.quality === 'Low' ? 0 : opt.quality === 'Medium' ? 1 : 2
  low = high = 0
  resize()
}
function enter(s) {
  state = s
  show(s)
  if (s !== 'play') input.clear()
  shake = 0
}
function home() {
  session++
  net.invalidate()
  reset(g, 356)
  enter('menu')
}
async function start() {
  if (state === 'loading') return
  audio.unlock(opt)
  const id = ++session
  enter('loading')
  const seed = await net.begin()
  if (id !== session) return
  reset(g, seed)
  timer = 180
  acc = 0
  $('count').textContent = '3'
  enter('count')
  audio.sfx(32)
  if (document.hidden || !document.hasFocus()) pause()
}
function pause() {
  if (state !== 'play' && state !== 'count') return
  net.invalidate()
  enter('pause')
}
function resume() {
  enter(timer ? 'count' : 'play')
  last = 0
}
function settings() {
  if (state === 'loading') return
  back = state
  enter('settings')
}
function close() {
  enter(back)
}
function end() {
  audio.sfx(16)
  save(g.score)
  enter('over')
  results(g)
  const id = session
  net.finish(g).then((result) => {
    if (id === session)
      $('status').textContent =
        result && result.score === g.score
          ? 'Server verified · ' + result.score
          : 'Local run · unverified'
  })
}
function command(key) {
  if (state === 'settings' && captureKey(key)) return false
  if (key === 'KeyF') {
    displayFPS = !displayFPS
    $('fps').hidden = !displayFPS
    return false
  }
  if (key === 'Escape') {
    if (state === 'settings') close()
    else if (state === 'pause') resume()
    else pause()
    return false
  }
  if (key === 'Enter' || key === 'Space') {
    if (state === 'menu' || state === 'over') {
      start()
      return false
    }
    if (state === 'pause') {
      resume()
      return false
    }
  }
  return state === 'play' || state === 'count'
}
function fixed(now) {
  if (state === 'count') {
    timer--
    if (!timer) {
      enter('play')
      audio.sfx(4)
    } else if (timer % 60 === 0) {
      $('count').textContent = timer / 60
      audio.sfx(32)
    }
  } else if (state === 'play') {
    const m = input.read(g)
    net.record(g, m, now)
    step(g, m)
    if (g.event) {
      audio.sfx(g.event, g.combo)
      if (g.event & 9) shake = opt.shake && !opt.motion ? 6 : 0
      if (g.event & 14) view.burst(g.event & 8 ? 0xff2856 : g.event & 4 ? 0x43faff : 0xc4ff38)
    }
    if (g.dead) end()
  }
}
function measure(ms) {
  elapsed += ms
  frames++
  if (elapsed < 1000) return
  const fps = (1000 * frames) / elapsed
  if (displayFPS)
    $('fps').textContent =
      Math.round(fps) + ' FPS · ' + (quality === 0 ? 'Low' : quality === 1 ? 'Medium' : 'High')
  if (opt.quality === 'Auto') {
    low = fps < 50 ? low + elapsed : 0
    high = fps > 57 ? high + elapsed : 0
    if (low >= 2000 && quality > 0) {
      quality--
      low = 0
      resize()
    }
    if (high >= 7000 && quality < 2) {
      quality++
      high = 0
      resize()
    }
  }
  frames = elapsed = 0
}
// Render throttling never changes the physics tick length. Bound the
// accumulator at six ticks, dropping excess time after a long stall.
function frame(now) {
  requestAnimationFrame(frame)
  if (document.hidden) return
  const raw = last ? Math.max(0, now - last) : 0
  last = now
  if (raw > 250) net.invalidate()
  const ms = Math.min(100, raw)
  budget += ms
  const interval = opt.cap === 'Display' ? 0 : 1000 / Number(opt.cap)
  acc = Math.min(100, acc + ms)
  if (budget + 0.15 < interval) return
  const sample = interval ? (renderLast ? now - renderLast : ms) : raw
  renderLast = now
  budget = interval ? Math.min(interval, budget - interval) : 0
  input.poll(command)
  while (acc >= dt) {
    fixed(now)
    acc -= dt
  }
  if (state === 'play' || state === 'count') hud(g)
  if (state === 'play') audio.song(g.speed)
  if (state !== 'pause' && state !== 'over' && state !== 'settings') clock += sample * 0.001
  shake *= Math.exp(-sample * 0.023)
  view.render(g, state === 'play' ? acc / dt : 1, clock, state === 'menu' || state === 'loading', shake)
  measure(sample)
}
let renderLast = 0
configure(qualityChange)
qualityChange()
home()
input.install(canvas, command)
$('start').onclick = $('retry').onclick = start
$('pause').onclick = pause
$('resume').onclick = resume
$('home').onclick = $('exit').onclick = home
$('options').onclick = $('preferences').onclick = settings
$('close').onclick = $('done').onclick = close
addEventListener('resize', resize)
addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
  last = renderLast = acc = elapsed = frames = budget = 0
})
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  pause()
})
canvas.addEventListener('webglcontextrestored', () => {
  view = renderer(canvas, opt)
  resize()
})
requestAnimationFrame(frame)
