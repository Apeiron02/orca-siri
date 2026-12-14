import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createOrca, processRunner } from '../src/orca.mjs'

function fake(result, envelope = { ok: true }) {
  const calls = []
  const orca = createOrca({ run: async (args) => { calls.push(args); return JSON.stringify({ ...envelope, result }) } })
  return { orca, calls }
}

test('list returns the chat rows', async () => {
  const { orca, calls } = fake({ agents: [{ orcaSessionId: 'a' }] })
  assert.deepEqual(await orca.list(), [{ orcaSessionId: 'a' }])
  assert.deepEqual(calls, [['agent', 'list', '--json']])
})

test('send passes the text with --text and returns the request id', async () => {
  const { orca, calls } = fake({ status: 'accepted', receipt: { requestId: 'r1' } })
  assert.deepEqual(await orca.send('a', 'hello "world" & del'), { requestId: 'r1' })
  assert.deepEqual(calls, [['agent', 'send', '--id', 'a', '--text', 'hello "world" & del', '--json']])
})

test('a refused send and ok:false throw', async () => {
  await assert.rejects(fake({ status: 'refused', message: 'nope' }).orca.send('a', 'x'), /nope/)
  await assert.rejects(fake(undefined, { ok: false, error: { message: 'down' } }).orca.list(), /down/)
})

test('the wait result is returned as is', async () => {
  const { orca, calls } = fake({ status: 'timed_out', blockedOn: 'question' })
  assert.deepEqual(await orca.wait('r1', 15), { status: 'timed_out', blockedOn: 'question' })
  assert.deepEqual(calls, [['agent', 'wait', 'r1', '--timeout', '15', '--json']])
})

test('lastReply picks the last assistant message', async () => {
  const entries = [
    { kind: 'message', role: 'assistant', text: 'old' },
    { kind: 'message', role: 'assistant', text: 'new' },
    { kind: 'message', role: 'user', text: 'question' },
    { kind: 'tool', name: 'Bash' }
  ]
  const { orca, calls } = fake({ state: 'done', entries })
  assert.deepEqual(await orca.lastReply('a'), { text: 'new', state: 'done' })
  assert.deepEqual(calls, [['agent', 'read', 'a', '--limit', '30', '--json']])
  assert.deepEqual(await fake({ entries: [] }).orca.lastReply('a'), { text: null, state: undefined })
})

test('stdout is returned on a non-zero exit, and no stdout is an error', async () => {
  const run = processRunner(process.execPath, { keepOutputOnFailure: true })
  assert.equal(await run(['-e', 'process.stdout.write("output"); process.exit(2)']), 'output')
  await assert.rejects(run(['-e', 'process.exit(1)']))
})

test('the process receives stdin', async () => {
  const run = processRunner(process.execPath)
  assert.equal(await run(['-e', 'process.stdin.pipe(process.stdout)'], 'input ğü'), 'input ğü')
})

test('output of a failed process is not treated as an answer by default', async () => {
  const run = processRunner(process.execPath)
  await assert.rejects(run(['-e', 'process.stdout.write("API Error"); process.exit(1)']))
})

test('a send error says whether the message may have been sent', async () => {
  const fails = (envelope, result) => fake(result, envelope).orca.send('a', 'x').then(() => assert.fail(), (e) => e.notSent === true)
  assert.equal(await fails({ ok: true }, { status: 'refused', message: 'nope' }), true)
  assert.equal(await fails({ ok: false, error: { code: 'agent_unknown', message: 'missing' } }), true)
  assert.equal(await fails({ ok: false, error: { code: 'runtime_timeout', message: 'late' } }), false)
  assert.equal(await fails({ ok: false, error: { code: 'operation_unknown', message: '?' } }), false)
})
