import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from '../src/server.mjs'
import { LANGUAGES } from '../src/languages.mjs'
import { loadConfig } from '../src/config.mjs'

async function start(t, overrides = {}) {
  const server = createServer({
    token: 'secret',
    ask: async (text, language) => `ask:${language}:${text}`,
    status: async (language) => `status:${language}`,
    log: () => {},
    ...overrides
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  const base = `http://127.0.0.1:${server.address().port}`
  return async (path, { token = 'secret', method = 'GET', body } = {}) => {
    const headers = token ? { authorization: `Bearer ${token}` } : {}
    const res = await fetch(base + path, { method, headers, body })
    return { status: res.status, json: await res.json() }
  }
}

test('a missing or wrong token gets 401', async (t) => {
  const call = await start(t)
  assert.deepEqual(await call('/hello', { token: null }), { status: 401, json: { say: 'Unauthorized request.' } })
  assert.deepEqual(await call('/merhaba', { token: 'wrong' }), { status: 401, json: { soyle: 'Yetkisiz istek.' } })
})

test('the greeting says the bridge is running', async (t) => {
  const call = await start(t)
  assert.deepEqual(await call('/hello'), { status: 200, json: { say: 'Orca bridge is running.' } })
  assert.deepEqual(await call('/merhaba'), { status: 200, json: { soyle: 'Orca köprüsü çalışıyor.' } })
})

test('the English routes use English fields', async (t) => {
  const call = await start(t)
  const ask = await call('/ask', { method: 'POST', body: JSON.stringify({ text: 'a' }) })
  assert.deepEqual(ask.json, { say: 'ask:en:a' })
  assert.deepEqual((await call('/status')).json, { say: 'status:en' })
})

test('the Turkish routes keep their fields', async (t) => {
  const call = await start(t)
  const ask = await call('/sor', { method: 'POST', body: JSON.stringify({ metin: 'a' }) })
  assert.deepEqual(ask.json, { soyle: 'ask:tr:a' })
  assert.deepEqual((await call('/durum')).json, { soyle: 'status:tr' })
})

test('an unknown path gets 404', async (t) => {
  const call = await start(t)
  assert.deepEqual(await call('/nope'), { status: 404, json: { say: 'There is no such command.' } })
})

test('a body over 4 KB gets 413; bad JSON or a missing field gets 400', async (t) => {
  const call = await start(t)
  const post = (body) => call('/ask', { method: 'POST', body })
  assert.equal((await post(JSON.stringify({ text: 'x'.repeat(5000) }))).status, 413)
  assert.equal((await post('{broken')).status, 400)
  assert.equal((await post('null')).status, 400)
  assert.equal((await post(JSON.stringify({ metin: 'a' }))).status, 400)
})

test('a flow error becomes a speakable sentence', async (t) => {
  const call = await start(t, { status: async () => { throw new Error('internal detail') } })
  assert.deepEqual(await call('/status'), { status: 200, json: { say: 'Something went wrong in the bridge.' } })
  assert.deepEqual(await call('/durum'), { status: 200, json: { soyle: 'Köprüde bir hata oldu.' } })
})

test('the done field is added only when the chat is closed', async (t) => {
  const call = await start(t, { ask: async (text, language) => (text === 'stop' ? LANGUAGES[language].phrases.stopped : 'summary') })
  const post = (path, body) => call(path, { method: 'POST', body: JSON.stringify(body) })
  assert.deepEqual((await post('/ask', { text: 'stop' })).json, { say: 'OK, I closed the chat.', done: 'yes' })
  assert.deepEqual((await post('/sor', { metin: 'stop' })).json, { soyle: 'Tamam, sohbeti kapattım.', bitti: 'evet' })
  assert.deepEqual((await post('/ask', { text: 'go on' })).json, { say: 'summary' })
})

test('every request is logged without the token or the text', async (t) => {
  const lines = []
  const call = await start(t, { onRequest: (line) => lines.push(line) })
  await call('/ask', { method: 'POST', body: JSON.stringify({ text: 'private request' }) })
  await call('/hello', { token: 'wrong' })
  assert.deepEqual(lines, ['POST /ask 200', 'GET /hello 401'])
})

const interfaces = {
  'Wi-Fi': [{ family: 'IPv4', address: '192.168.1.5' }],
  Tailscale: [
    { family: 'IPv6', address: 'fd7a:115c:a1e0::1' },
    { family: 'IPv4', address: '100.101.102.103' }
  ]
}
const configPath = () => join(mkdtempSync(join(tmpdir(), 'orca-siri-')), 'config.json')

test('a missing config is created with a random token and the Tailscale address', () => {
  const path = configPath()
  const first = loadConfig(path, interfaces)
  assert.match(first.token, /^[0-9a-f]{64}$/)
  assert.equal(first.host, '100.101.102.103')
  assert.equal(first.port, 8765)
  assert.deepEqual(loadConfig(path, {}), first)
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).token, first.token)
})

test('no config is written without a Tailscale address', () => {
  const path = configPath()
  assert.throws(() => loadConfig(path, { 'Wi-Fi': interfaces['Wi-Fi'] }), /Tailscale/)
  assert.throws(() => readFileSync(path), /ENOENT/)
})

test('config rejects non-Tailscale addresses', () => {
  const path = configPath()
  writeFileSync(path, JSON.stringify({ token: 'a'.repeat(64), host: '0.0.0.0', port: 8765 }))
  assert.throws(() => loadConfig(path), /0\.0\.0\.0/)
  writeFileSync(path, JSON.stringify({ token: 'a'.repeat(64), host: '192.168.1.218', port: 8765 }))
  assert.throws(() => loadConfig(path), /Tailscale/)
})
