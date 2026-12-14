import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFlows } from '../src/flows.mjs'

const row = (over) => ({ orcaSessionId: 'kuzey', kind: 'chat', state: 'done', workspace: 'kuzey-yukseltme', title: null, updatedAt: 5, ...over })
const twoChats = () => [row({ updatedAt: 1 }), row({ orcaSessionId: 'new', workspace: 'orca-dev', updatedAt: 9 })]

function fake({ agents = [row()], verdict = { status: 'done', outcome: 'success' }, reply = { text: 'long reply', state: 'done' }, fail = false } = {}) {
  const calls = { send: [], wait: [], summarize: [] }
  const orca = {
    list: async () => { if (fail) throw new Error('down'); return agents },
    send: async (id, text) => { calls.send.push([id, text]); return { requestId: 'r1' } },
    wait: async (requestId, seconds) => { calls.wait.push([requestId, seconds]); return verdict },
    lastReply: async () => reply
  }
  const summarize = async (text, language) => { calls.summarize.push([text, language]); return 'summary' }
  return { flows: createFlows({ orca, summarize, log: () => {} }), calls }
}

test('empty or dash-only input is not sent', async () => {
  const { flows, calls } = fake()
  assert.equal(await flows.ask('   ', 'en'), "I didn't hear anything.")
  assert.equal(await flows.ask('--', 'tr'), 'Bir şey duyamadım.')
  assert.equal(calls.send.length, 0)
})

test('leading dashes are dropped and the bridge waits 15 seconds', async () => {
  const { flows, calls } = fake()
  await flows.ask(' --now run the tests ', 'en')
  assert.deepEqual(calls.send, [['kuzey', 'now run the tests']])
  assert.deepEqual(calls.wait, [['r1', 15]])
})

test('says so when there is no chat', async () => {
  const { flows } = fake({ agents: [] })
  assert.equal(await flows.ask('hello', 'en'), "I couldn't find an open chat.")
  assert.equal(await flows.status('tr'), 'Açık sohbet bulamadım.')
})

test('a finished task is summarized in the language of the request', async () => {
  const { flows, calls } = fake()
  assert.equal(await flows.ask('hello', 'en'), 'kuzey yukseltme: summary')
  assert.equal(await flows.ask('selam', 'tr'), 'kuzey yukseltme: summary')
  assert.deepEqual(calls.summarize, [['long reply', 'en'], ['long reply', 'tr']])
})

test('a failed task', async () => {
  const { flows } = fake({ verdict: { status: 'done', outcome: 'failure' } })
  assert.equal(await flows.ask('hello', 'en'), "kuzey yukseltme: the task didn't complete.")
  assert.equal(await flows.ask('selam', 'tr'), 'kuzey yukseltme: iş tamamlanamadı.')
})

const waitingEn = "kuzey yukseltme: it's waiting for your approval or answer. You need to reply on the computer."
const waitingTr = 'kuzey yukseltme: onayını ya da cevabını bekliyor. Bilgisayardan yanıtlaman gerek.'

test('a session waiting for a person', async () => {
  const timedOut = fake({ verdict: { status: 'timed_out', blockedOn: 'permission' } })
  assert.equal(await timedOut.flows.ask('hello', 'en'), waitingEn)
  assert.equal(await fake({ agents: [row({ state: 'blocked' })] }).flows.status('en'), waitingEn)
  assert.equal(await fake({ agents: [row({ state: 'waiting' })] }).flows.status('tr'), waitingTr)
})

test('a running task never reads the previous reply', async () => {
  const sent = fake({ verdict: { status: 'timed_out' } })
  assert.equal(await sent.flows.ask('hello', 'en'), 'kuzey yukseltme: I sent it, still working. Say status later.')
  assert.equal(await sent.flows.ask('selam', 'tr'), 'kuzey yukseltme: gönderdim, sürüyor. Sonra Orca durum de.')
  const working = fake({ agents: [row({ state: 'working' })] })
  assert.equal(await working.flows.status('en'), 'kuzey yukseltme: still working.')
  assert.deepEqual([...sent.calls.summarize, ...working.calls.summarize], [])
})

test('says working when history shows a running turn although the list says done', async () => {
  const { flows, calls } = fake({ reply: { text: 'old', state: 'working' } })
  assert.equal(await flows.status('tr'), 'kuzey yukseltme: hâlâ çalışıyor.')
  assert.deepEqual(calls.summarize, [])
})

test('a send that cannot be tracked', async () => {
  const { flows } = fake({ verdict: { status: 'unproven' } })
  assert.equal(await flows.ask('hello', 'en'), "kuzey yukseltme: I sent it but I can't track it. Say status later.")
  assert.equal(await flows.ask('selam', 'tr'), 'kuzey yukseltme: gönderdim ama takip edemiyorum. Sonra Orca durum de.')
})

test('status summarizes a finished task', async () => {
  assert.equal(await fake().flows.status('en'), 'kuzey yukseltme: done. summary')
  assert.equal(await fake().flows.status('tr'), 'kuzey yukseltme: bitti. summary')
})

test('status describes the session the last message went to', async () => {
  const { flows } = fake({ agents: twoChats() })
  assert.equal(await flows.status('en'), 'orca dev: done. summary')
  await flows.ask('kuzey run the tests', 'en')
  assert.equal(await flows.status('en'), 'kuzey yukseltme: done. summary')
})

test('an Orca failure becomes a speakable sentence', async () => {
  const { flows } = fake({ fail: true })
  assert.equal(await flows.ask('hello', 'en'), "I couldn't reach Orca.")
  assert.equal(await flows.status('tr'), "Orca'ya ulaşamadım.")
})

test('an error after sending does not ask to send again', async () => {
  const orca = {
    list: async () => [row()],
    send: async () => ({ requestId: 'r1' }),
    wait: async () => { throw new Error('dropped') },
    lastReply: async () => ({ text: null })
  }
  const flows = createFlows({ orca, summarize: async () => '', log: () => {} })
  assert.equal(await flows.ask('hello', 'en'), "kuzey yukseltme: I sent it but I can't track it. Say status later.")
})

test('an unknown turn state does not read the last message as the reply', async () => {
  const { flows, calls } = fake({ reply: { text: 'old', state: undefined } })
  assert.equal(await flows.status('en'), "kuzey yukseltme: I'm not sure it finished. Check on the computer.")
  assert.equal(await flows.status('tr'), 'kuzey yukseltme: bittiğinden emin değilim. Bilgisayardan kontrol et.')
  assert.deepEqual(calls.summarize, [])
})

test('status does not read the old reply before a queued message finishes', async () => {
  const { flows, calls } = fake({ verdict: { status: 'timed_out', stage: 'queued' } })
  await flows.ask('hello', 'en')
  assert.equal(await flows.status('en'), 'kuzey yukseltme: still working.')
  assert.deepEqual(calls.wait.at(-1), ['r1', 1])
  assert.deepEqual(calls.summarize, [])
})

test('reports an approval prompt ahead of a queued message', async () => {
  let listed = 0
  const orca = {
    list: async () => [row({ state: listed++ === 0 ? 'working' : 'blocked' })],
    send: async () => ({ requestId: 'r1' }),
    wait: async () => ({ status: 'timed_out', stage: 'queued' }),
    lastReply: async () => ({ text: 'old', state: 'done' })
  }
  const flows = createFlows({ orca, summarize: async () => 'summary', log: () => {} })
  assert.equal(await flows.ask('hello', 'en'), waitingEn)
})

test('never says only the name when a new turn started or there is no reply', async () => {
  const newer = fake({ reply: { text: 'other', state: 'working' } })
  assert.equal(await newer.flows.ask('hello', 'en'), 'kuzey yukseltme: it finished, but new work has started.')
  const empty = fake({ reply: { text: null, state: 'done' } })
  assert.equal(await empty.flows.ask('hello', 'en'), 'kuzey yukseltme: done. Read the reply on the computer.')
  assert.equal(await empty.flows.status('tr'), 'kuzey yukseltme: bitti. Cevabı bilgisayardan oku.')
  assert.deepEqual(newer.calls.summarize, [])
})

test('a refused message is not reported as sent', async () => {
  const { flows } = fake({ verdict: { status: 'refused' } })
  assert.equal(await flows.ask('hello', 'en'), "kuzey yukseltme: it didn't accept the message.")
})

function failingSend(error) {
  const orca = {
    list: async () => [row()],
    send: async () => { throw error },
    wait: async () => ({ status: 'done', outcome: 'success' }),
    lastReply: async () => ({ text: 'old', state: 'done' })
  }
  return createFlows({ orca, summarize: async () => 'old summary', log: () => {} })
}

test('an uncertain send does not invite saying it again', async () => {
  const flows = failingSend(new Error('runtime_timeout'))
  assert.equal(await flows.ask('hello', 'en'), "kuzey yukseltme: I'm not sure it was sent. Check on the computer before saying it again.")
  assert.equal(await flows.status('en'), "kuzey yukseltme: I'm not sure your last message went through. Check on the computer.")
  assert.equal(await flows.status('tr'), 'kuzey yukseltme: son mesajın gidip gitmediğinden emin değilim. Bilgisayardan kontrol et.')
})

test('a send that certainly failed is reported as refused', async () => {
  const flows = failingSend(Object.assign(new Error('no'), { notSent: true }))
  assert.equal(await flows.ask('selam', 'tr'), 'kuzey yukseltme: mesajı kabul etmedi.')
})

test('a follow-up without a name goes to the chat used last', async () => {
  const { flows, calls } = fake({ agents: twoChats() })
  await flows.ask('kuzey run the tests', 'en')
  await flows.ask('so what was the result', 'en')
  await flows.ask('orca dev what happened', 'en')
  await flows.ask('keep going', 'en')
  assert.deepEqual(calls.send.map(([id]) => id), ['kuzey', 'kuzey', 'new', 'new'])
})

test('falls back to the newest chat when the last used one is closed', async () => {
  const agents = twoChats()
  const { flows, calls } = fake({ agents })
  await flows.ask('kuzey run the tests', 'en')
  agents.shift()
  await flows.ask('keep going', 'en')
  assert.equal(calls.send.at(-1)[0], 'new')
})

test('English stop phrases close the chat without sending', async () => {
  const { flows, calls } = fake()
  const phrases = ['Stop', 'stop.', "That's all", 'That’s all, thank you', 'OK, stop', "I'm done", "We're done", 'End the chat', 'close the conversation', 'Goodbye', 'Never mind', 'cancel']
  for (const phrase of phrases) assert.equal(await flows.ask(phrase, 'en'), 'OK, I closed the chat.', phrase)
  assert.equal(calls.send.length, 0)
})

test('Turkish stop phrases close the chat without sending', async () => {
  const { flows, calls } = fake()
  const phrases = ['Bitir', 'bitir.', 'Bitirebiliriz', 'Sohbeti bitirelim', 'Tamam, sohbeti kapat', 'KAPATALIM', 'Yeter', 'Vazgeç', 'sohbeti sonlandır']
  for (const phrase of phrases) assert.equal(await flows.ask(phrase, 'tr'), 'Tamam, sohbeti kapattım.', phrase)
  assert.equal(calls.send.length, 0)
})

test('a work request that merely contains a stop word is sent', async () => {
  const { flows, calls } = fake()
  for (const phrase of ['stop the server', 'close the chat window in the app', 'are we done with the migration tests']) await flows.ask(phrase, 'en')
  for (const phrase of ['testleri bitir', 'bitirme projesini aç', 'sunucuyu kapat']) await flows.ask(phrase, 'tr')
  assert.equal(calls.send.length, 6)
})

test('asking for status inside the loop is not sent to the agent', async () => {
  const { flows, calls } = fake()
  for (const phrase of ['Status', 'status?', "What's the status", 'Give me the latest status', 'Any updates?', 'Is it done yet', "How's it going"]) {
    assert.equal(await flows.ask(phrase, 'en'), 'kuzey yukseltme: done. summary', phrase)
  }
  for (const phrase of ['Durum', 'durum ne?', 'Son durum ne', 'Ne durumda', 'durumu söyle']) {
    assert.equal(await flows.ask(phrase, 'tr'), 'kuzey yukseltme: bitti. summary', phrase)
  }
  assert.equal(calls.send.length, 0)
})

test('a work request that merely mentions status is sent', async () => {
  const { flows, calls } = fake()
  await flows.ask('check the status of the server', 'en')
  await flows.ask('sunucunun durumunu kontrol et', 'tr')
  assert.equal(calls.send.length, 2)
})

test('an unnamed home folder session is named in the language of the request', async () => {
  const agents = [row({ workspace: '~' })]
  assert.equal(await fake({ agents }).flows.status('en'), 'home folder session: done. summary')
  assert.equal(await fake({ agents }).flows.status('tr'), 'ev klasörü oturumu: bitti. summary')
})

test('a message for a project with no open chat is not sent anywhere else', async () => {
  const { flows, calls } = fake({ agents: [row({ repo: 'Billing' })] })
  assert.equal(
    await flows.ask('Falanca projesinde testleri çalıştır', 'tr'),
    'O adda açık sohbeti olan bir proje bulamadım, mesajı göndermedim. Açık olanlar: Billing.'
  )
  assert.equal(
    await flows.ask('in the falcon project run the tests', 'en'),
    "I couldn't find a project by that name with an open chat, so I didn't send it. Open projects: Billing."
  )
  assert.equal(calls.send.length, 0)
})
