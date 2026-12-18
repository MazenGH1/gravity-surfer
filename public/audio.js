// A fixed bank of persistent oscillators. Automation is scheduled on the
// audio clock, so a busy renderer never allocates new voice nodes.
let ctx,
  master,
  music,
  noise,
  beat = 0,
  next = 0,
  opt
const voices = []
const bass = [55, 55, 82.4, 55, 65.4, 65.4, 98, 82.4, 49, 49, 73.4, 49, 65.4, 82.4, 98, 110]
export function unlock(settings) {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume()
    return
  }
  if (!window.AudioContext) return
  opt = settings
  ctx = new AudioContext()
  master = ctx.createGain()
  music = ctx.createGain()
  music.connect(master)
  master.connect(ctx.destination)
  for (let i = 0; i < 8; i++) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    gain.gain.value = 0
    osc.type = i === 3 ? 'sawtooth' : i === 5 ? 'triangle' : 'sine'
    osc.connect(gain)
    gain.connect(i >= 5 ? music : master)
    osc.start()
    voices.push({ osc, gain })
  }
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
    samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i * i * 751.735)
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter()
  src.buffer = buffer
  src.loop = true
  filter.type = 'bandpass'
  noise = ctx.createGain()
  noise.gain.value = 0
  src.connect(filter)
  filter.connect(noise)
  noise.connect(master)
  src.start()
  noise.filter = filter
  volume()
}
export function volume() {
  if (!ctx) return
  master.gain.setTargetAtTime(opt.mute ? 0 : opt.volume, ctx.currentTime, 0.01)
  music.gain.setTargetAtTime(opt.music, ctx.currentTime, 0.02)
}
function note(i, hz, end, duration, level, t) {
  const v = voices[i],
    a = v.gain.gain,
    f = v.osc.frequency
  a.cancelScheduledValues(t)
  f.cancelScheduledValues(t)
  f.setValueAtTime(hz, t)
  f.exponentialRampToValueAtTime(end, t + duration)
  a.setValueAtTime(0.0001, t)
  a.linearRampToValueAtTime(level, t + 0.008)
  a.exponentialRampToValueAtTime(0.0001, t + duration)
}
export function sfx(code, combo = 1) {
  if (!ctx || opt.mute) return
  const t = ctx.currentTime
  if (code & 1) {
    const f = noise.filter.frequency,
      a = noise.gain
    f.cancelScheduledValues(t)
    a.cancelScheduledValues(t)
    f.setValueAtTime(1900, t)
    f.exponentialRampToValueAtTime(95, t + 0.22)
    a.setValueAtTime(0, t)
    a.linearRampToValueAtTime(0.47, t + 0.044)
    a.linearRampToValueAtTime(0, t + 0.23)
    note(0, 320, 58, 0.21, 0.24, t)
  }
  if (code & 2) note(1, 490 + combo * 68, 780 + combo * 88, 0.15, 0.22, t)
  if (code & 4) note(2, 440, 1320, 0.44, 0.28, t)
  if (code & 8) note(3, 157, 31, 0.27, 0.15, t)
  if (code & 16) note(4, 330, 38, 0.96, 0.29, t)
  if (code & 32) note(0, 660, 660, 0.1, 0.2, t)
}
export function song(speed) {
  if (!ctx || opt.mute || !opt.music) return
  const t = ctx.currentTime
  if (next < t - 0.05) next = t
  if (next > t + 0.055) return
  const b = bass[beat & 15]
  if (beat % 2 === 0) note(5, b, b, 0.23, 0.26, next)
  if (beat % 4 === 0) note(6, 140, 38, 0.15, 0.5, next)
  if (beat % 4 === 2 || (speed > 47 && beat % 2 === 1) || speed > 60)
    note(7, b * 8, b * 8, 0.09, 0.13, next)
  beat++
  next += 0.167 - 0.00075 * speed
}
