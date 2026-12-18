import { randomBytes } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server.js'
import { create, step, reset } from '../public/physics.js'
import { once } from 'node:events'
import { createServer } from 'node:net'

test('HTTP verification and anti-replay controls', async (t) => {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  const origin = 'http://127.0.0.1:' + port
  let now = 1800000000000
  const app = service(origin, randomBytes(32), 'public', () => now).listen(port, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => app.close())
  const post = (path, obj, site = origin) =>
    fetch(origin + path, {
      method: 'POST',
      headers: { origin: site, 'content-type': 'application/json' },
      body: JSON.stringify(obj),
    })
  const start = async () => (await post('/run', {})).json()
  const finish = (data) => post('/finish', data)
  const page = await fetch(origin)
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.equal((await fetch(origin + '/server.js')).status, 404)
  assert.equal((await post('/run', {}, 'https://example.org')).status, 403)
  assert.equal((await post('/run', { x: 1 })).status, 400)
  assert.equal((await finish({ junk: 'a'.repeat(65536) })).status, 413)
  const { token, seed } = await start()
  const g = create()
  reset(g, seed)
  while (!g.dead) step(g, 0)
  const body = { token, ticks: g.tick, log: [] }
  now += 3000 + Math.round((g.tick * 1000) / 60)
  assert.equal((await finish({ ...body, score: 777 })).status, 400)
  const fake = token.slice(0, -1) + (token.endsWith('X') ? 'Y' : 'X')
  assert.equal((await finish({ ...body, token: fake })).status, 403)
  const result = await finish(body)
  assert.equal(result.status, 200)
  assert.equal((await result.json()).score, g.score)
  assert.equal((await finish(body)).status, 403)
  const early = await start()
  assert.equal((await finish({ ...body, token: early.token })).status, 400)
  const expired = await start()
  now += 901000
  assert.equal((await finish({ ...body, token: expired.token })).status, 403)
  for (let i = 0; i < 24; i++) assert.equal((await post('/run', {})).status, 200)
  assert.equal((await post('/run', {})).status, 429)
})

