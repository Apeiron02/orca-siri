import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSummarizer } from '../src/summary.mjs'

test('the text goes through stdin and tools are disabled', async () => {
  let seen
  const summarize = createSummarizer({ run: async (args, stdin) => { seen = { args, stdin }; return ' short summary \n' } })
  assert.equal(await summarize('long text', 'en'), 'short summary')
  assert.equal(seen.stdin, 'long text')
  assert.equal(seen.args[seen.args.indexOf('--tools') + 1], '')
  for (const flag of ['-p', '--strict-mcp-config', '--no-session-persistence', '--safe-mode']) assert.ok(seen.args.includes(flag), flag)
  assert.ok(!seen.args.join(' ').includes('long text'))
})

test('the summary is requested in the language of the request', async () => {
  const prompts = []
  const summarize = createSummarizer({ run: async (args) => { prompts.push(args[args.indexOf('-p') + 1]); return 'x' } })
  await summarize('text', 'en')
  await summarize('text', 'tr')
  assert.match(prompts[0], /English sentences/)
  assert.match(prompts[1], /Türkçe cümleyle/)
})

test('only the end of a long input is used', async () => {
  let seen
  const summarize = createSummarizer({ run: async (_args, stdin) => { seen = stdin; return 'x' } })
  await summarize('a'.repeat(100) + 'b'.repeat(6000), 'en')
  assert.equal(seen, 'b'.repeat(6000))
})

test('the first two sentences are read when summarizing fails', async () => {
  const text = '**Done.** Tests passed.\nA third sentence here.'
  const broken = createSummarizer({ run: async () => { throw new Error('sign-in expired') }, log: () => {} })
  assert.equal(await broken(text, 'en'), 'Done. Tests passed.')
  const empty = createSummarizer({ run: async () => '  ', log: () => {} })
  assert.equal(await empty(text, 'tr'), 'Done. Tests passed.')
  assert.equal((await empty('k'.repeat(900), 'en')).length, 300)
})
