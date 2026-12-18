let token = '',
  count = 0,
  held = 0,
  startTime = 0
const log = new Uint32Array(10000)
async function post(path, data) {
  const r = await fetch('./' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(2400),
  })
  if (!r.ok) throw Error('unverified')
  return r.json()
}
export async function begin() {
  token = ''
  count = held = 0
  if (!document.querySelector('meta[name=verification]'))
    return crypto.getRandomValues(new Uint32Array(1))[0] || 1
  try {
    const result = await post('run', {})
    if (Number.isInteger(result.seed) && typeof result.token === 'string') {
      token = result.token
      startTime = performance.now()
      return result.seed
    }
  } catch {}
  return crypto.getRandomValues(new Uint32Array(1))[0] || 1
}
export function invalidate() {
  token = ''
}
export function record(g, m, now) {
  if (!token) return
  if (
    now - startTime > 899000 ||
    Math.abs(now - startTime - 3000 - (g.tick * 1000) / 60) > 1500 ||
    !Number.isSafeInteger(g.score) ||
    g.score < 0 ||
    g.score > 999999999 ||
    count === log.length
  ) {
    token = ''
    return
  }
  if (m !== held) {
    log[count++] = g.tick
    log[count++] = m
    held = m & 3
  }
}
export async function finish(g) {
  if (!token) return null
  const data = { token, ticks: g.tick, log: Array.from(log.subarray(0, count)) }
  token = ''
  try {
    return await post('finish', data)
  } catch {
    return null
  }
}
