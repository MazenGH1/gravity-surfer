import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { create, reset, step } from './public/physics.js'

const ttl = 900000,
  maxBytes = 65536
const headers = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
}
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
}
const exact = (o, n) =>
  o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === n
// Check canonical input transitions before spending CPU on a replay.
// No simulation state, duration-derived rewards or score comes from the client.
export function replay(seed, ticks, log) {
  if (
    !Number.isInteger(ticks) ||
    ticks < 1 ||
    ticks > 54000 ||
    !Array.isArray(log) ||
    log.length % 2 ||
    log.length > 10000
  )
    return null
  let prev = -1,
    lastFlip = -12,
    last = 0
  for (let j = 0; j < log.length; j += 2) {
    const t = log[j],
      m = log[j + 1],
      action = m & 28
    if (
      !Number.isInteger(t) ||
      t <= prev ||
      t >= ticks ||
      !Number.isInteger(m) ||
      m < 0 ||
      m > 18 ||
      (m & 3) === 3 ||
      (action && action & (action - 1)) ||
      (!action && m === last) ||
      (j >= 40 && t - log[j - 40] < 60)
    )
      return null
    if (action) {
      if (t - lastFlip < 12) return null
      lastFlip = t
    }
    prev = t
    last = m & 3
  }
  const g = create()
  reset(g, seed)
  let j = 0,
    held = 0
  for (let i = 0; i < ticks; i++) {
    let m = held
    if (log[j] === i) {
      m = log[j + 1]
      held = m & 3
      j += 2
    }
    step(g, m)
    if (g.dead && i + 1 !== ticks) return null
  }
  // No more than 4 cells per 30 m row, plus the first row.
  if (!g.dead || g.score > Math.ceil(ticks * 0.72) + 800 * (1 + Math.floor((ticks * 72) / 3000)))
    return null
  return { score: g.score, cells: g.cells, distance: Math.floor(g.dist / 100), combo: g.best }
}
export function service(origin, secret, dir = 'public', now = Date.now) {
  const files = new Map(),
    buckets = new Map(),
    runs = new Map()
  for (const name of readdirSync(dir))
    if (Object.hasOwn(mime, extname(name))) files.set('/' + name, readFileSync(dir + '/' + name))
  files.set(
    '/index.html',
    Buffer.from(
      files
        .get('/index.html')
        .toString()
        .replace('<head>', '<head><meta name="verification" content="enabled">'),
    ),
  )
  const secure = origin.startsWith('https://')
  const sign = (body) => createHmac('sha256', secret).update(body).digest('base64url')
  let lastSweep = 0
  function allow(key, max, time) {
    let b = buckets.get(key)
    if (!b || time >= b.until) {
      if (buckets.size >= 10000) return false
      b = { until: time + 60000, count: 0 }
      buckets.set(key, b)
    }
    return ++b.count <= max
  }
  return createServer(
    { requestTimeout: 10000, headersTimeout: 8000, maxHeaderSize: 8192 },
    async (req, res) => {
      // HTTPS deployment is loopback-only behind a trusted reverse proxy.
      // The proxy must overwrite X-Real-IP, not append an untrusted header.
      const real = req.headers['x-real-ip']
      const time = now(),
        ip = secure && typeof real === 'string' && isIP(real) ? real : req.socket.remoteAddress,
        path = req.url
      function reply(code, data, type = 'application/json') {
        if (res.destroyed) return
        res.writeHead(code, {
          ...headers,
          ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
          'Content-Type': type,
        })
        res.end(type === 'application/json' ? JSON.stringify(data) : data)
      }
      function reject(code, reason) {
        if (code !== 429 || allow('warnings', 10, time)) console.warn('Request rejected', code, reason)
        reply(code, { error: reason })
      }
      if (time - lastSweep >= 30000) {
        for (const [k, v] of buckets) if (time >= v.until) buckets.delete(k)
        for (const [k, v] of runs) if (time >= v.expires) runs.delete(k)
        lastSweep = time
      }
      if (!allow(ip, 240, time)) return reject(429, 'rate')
      if (
        req.headers.host !== new URL(origin).host ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return reject(403, 'origin')
      if (req.method === 'GET') {
        if (req.headers['transfer-encoding'] || Number(req.headers['content-length'] || 0) !== 0)
          return reject(400, 'body')
        const name = path === '/' ? '/index.html' : path
        if (!files.has(name)) return reply(404, { error: 'missing' })
        return reply(200, files.get(name), mime[extname(name)])
      }
      if (req.method !== 'POST' || !['/run', '/finish'].includes(path)) return reject(405, 'method')
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return reject(403, 'request')
      if (!allow(ip + path, 24, time) || !allow(path, 120, time)) return reject(429, 'rate')
      const limit = path === '/run' ? 8 : maxBytes
      if (+req.headers['content-length'] > limit) return reject(413, 'size')
      let len = 0,
        body = ''
      try {
        for await (const chunk of req) {
          len += chunk.length
          if (len > limit) return reject(413, 'size')
          body += chunk.toString('latin1')
        }
        if (!/^[\x20-\x7e]+$/.test(body)) return reject(400, 'encoding')
        const data = JSON.parse(body)
        if (path === '/run') {
          if (!exact(data, 0) || runs.size >= 2000) return reject(400, 'start')
          const seed = randomBytes(4).readUInt32BE() || 1,
            start = now()
          const payload = seed + '.' + start + '.' + randomBytes(16).toString('hex')
          const sig = sign(payload)
          runs.set(sig, { seed, start, expires: start + ttl })
          return reply(200, { seed, token: payload + '.' + sig })
        }
        if (
          !exact(data, 3) ||
          typeof data.token !== 'string' ||
          !/^\d{1,10}\.\d{13}\.[a-f0-9]{32}\.[\w-]{43}$/.test(data.token)
        )
          return reject(400, 'schema')
        const sig = data.token.slice(-43),
          run = runs.get(sig)
        if (!timingSafeEqual(Buffer.from(sig), Buffer.from(sign(data.token.slice(0, -44)))) || !run)
          return reject(403, 'token')
        runs.delete(sig) // burn atomically before replay, including invalid attempts
        const elapsed = now() - run.start
        if (
          elapsed >= ttl ||
          !Number.isInteger(data.ticks) ||
          Math.abs(elapsed - 3000 - (data.ticks * 1000) / 60) > 1800
        )
          return reject(400, 'duration')
        const result = replay(run.seed, data.ticks, data.log)
        if (!result) return reject(400, 'replay')
        reply(200, result)
      } catch {
        reject(400, 'format')
      }
    },
  )
}
if (
  process.argv[1] &&
  import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.PORT || 8080),
    origin = process.env.ORIGIN || 'http://127.0.0.1:' + port
  const production = process.env.NODE_ENV === 'production'
  if (
    new URL(origin).origin !== origin ||
    (production &&
      (!origin.startsWith('https://') || !/^[a-f0-9]{64}$/i.test(process.env.RUN_SECRET || '')))
  )
    throw Error('Set canonical HTTPS ORIGIN and 64 hex digit RUN_SECRET')
  service(origin, process.env.RUN_SECRET || randomBytes(32), production ? 'dist' : 'public').listen(
    port,
    '127.0.0.1',
    () => console.log(origin),
  )
}
