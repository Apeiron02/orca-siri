import { test } from 'node:test'
import assert from 'node:assert/strict'
import { namesUnknownProject, pickSession, projectNames, sessionName } from '../src/select.mjs'

const row = (over) => ({ orcaSessionId: 'id', kind: 'chat', state: 'done', workspace: 'ws', title: null, updatedAt: 1, ...over })
const kuzey = row({ orcaSessionId: 'kuzey', workspace: 'kuzey-yukseltme', repo: 'Deniz-Market-3-Mart', title: 'Kuzey modernizasyon', updatedAt: 1 })
const newer = row({ orcaSessionId: 'new', workspace: 'orca-dev', updatedAt: 9 })
const home = 'home folder session'

test('terminal rows and rows without an id are ignored', () => {
  const agents = [row({ orcaSessionId: 't', kind: 'terminal', updatedAt: 50 }), row({ orcaSessionId: null, updatedAt: 60 }), kuzey]
  assert.equal(pickSession(agents, 'hello').orcaSessionId, 'kuzey')
})

test('without a name the most recently updated chat is picked', () => {
  assert.equal(pickSession([kuzey, newer], 'run the tests').orcaSessionId, 'new')
})

test('a workspace said with Turkish letters is found', () => {
  assert.equal(pickSession([kuzey, newer], 'Kuzey Yükseltme projesinde testleri çalıştır').orcaSessionId, 'kuzey')
  assert.equal(pickSession([kuzey, newer], 'KUZEY YÜKSELTME durumu ne').orcaSessionId, 'kuzey')
})

test('the first word matches the first part of a workspace name', () => {
  assert.equal(pickSession([kuzey, newer], 'Kuzey run the tests').orcaSessionId, 'kuzey')
})

test('a single word in the middle of a sentence does not match', () => {
  assert.equal(pickSession([kuzey, newer], 'run the tests for kuzey').orcaSessionId, 'new')
})

test('returns null when there is no chat', () => {
  assert.equal(pickSession([], 'hello'), null)
  assert.equal(pickSession([row({ kind: 'terminal' })], 'hello'), null)
})

test('dashes in a session name are read as spaces', () => {
  assert.equal(sessionName(kuzey, home), 'kuzey yukseltme')
})

test('an unreadable workspace name is replaced by the title or the given fallback', () => {
  assert.equal(sessionName(row({ workspace: '~', title: 'Tailscale issue' }), home), 'Tailscale issue')
  assert.equal(sessionName(row({ workspace: '~', title: null }), home), home)
})

const billing = row({ orcaSessionId: 'billing', workspace: 'main', repo: 'Billing', updatedAt: 20 })

test('mentioning the main branch does not pick another project on main', () => {
  assert.equal(pickSession([billing, kuzey, newer], 'merge the changes in Kuzey Yükseltme into main').orcaSessionId, 'kuzey')
  assert.equal(pickSession([billing, newer], 'merge the changes into main').orcaSessionId, 'billing')
  assert.equal(pickSession([kuzey, billing], 'update the main branch for kuzey').orcaSessionId, 'billing')
  assert.equal(pickSession([row({ orcaSessionId: 'old-main', workspace: 'main', updatedAt: 1 }), newer], 'update the main branch').orcaSessionId, 'new')
})

test('a more specific name beats a newer but shorter match', () => {
  const short = row({ orcaSessionId: 'short', workspace: 'market', updatedAt: 30 })
  assert.equal(pickSession([short, kuzey], 'kuzey yükseltme market ekranını düzelt').orcaSessionId, 'kuzey')
})

test('a generically named workspace is named by repo and title', () => {
  assert.equal(sessionName(billing, home), 'Billing main')
  assert.equal(sessionName({ ...billing, title: 'Price table' }, home), 'Billing Price table')
})

const shop = row({ orcaSessionId: 'shop', workspace: 'kuzey-yukseltme', repo: 'Deniz-Market-3-Mart', updatedAt: 1 })
const phase = row({ orcaSessionId: 'phase', workspace: 'main', repo: 'team-up-phase-2x90', title: 'Login review', updatedAt: 2 })
const phaseDemo = row({ orcaSessionId: 'phase-demo', workspace: 'main', repo: 'team-up-phase-2x90', title: 'Demo sync', updatedAt: 3 })
const projects = [shop, phase, phaseDemo, billing, row({ orcaSessionId: 'home', workspace: '~', repo: '~', updatedAt: 99 })]
const picked = (said, previous) => pickSession(projects, said, previous).orcaSessionId

test('the first words of a long project name are enough', () => {
  assert.equal(picked('Deniz Market projesinde testleri çalıştır'), 'shop')
  assert.equal(picked('run the tests in deniz market'), 'shop')
  assert.equal(picked('team up projesinde testleri çalıştır'), 'phase-demo')
})

test('one leading word is enough at the start or right before "project"', () => {
  assert.equal(picked('Deniz testleri çalıştır'), 'shop')
  assert.equal(picked('testleri deniz projesinde çalıştır'), 'shop')
  assert.equal(picked('run the tests in the deniz project'), 'shop')
  assert.equal(picked('run the tests for deniz'), 'home')
})

test('a Turkish suffix written without an apostrophe still matches', () => {
  assert.equal(picked('Billingde testleri çalıştır'), 'billing')
  assert.equal(picked('deniz markette testleri çalıştır'), 'shop')
})

test('among equal matches the chat used last wins', () => {
  assert.equal(picked('team up projesinde devam et', 'phase'), 'phase')
  assert.equal(picked('team up projesinde devam et'), 'phase-demo')
})

test('a sentence that opens with an unknown project name is noticed', () => {
  assert.equal(namesUnknownProject(projects, 'Falanca projesinde testleri çalıştır'), true)
  assert.equal(namesUnknownProject(projects, 'in the falcon project run the tests'), true)
  assert.equal(namesUnknownProject(projects, 'Deniz Market projesinde testleri çalıştır'), false)
})

test('ordinary mentions of a project are not taken for a name', () => {
  for (const said of ['bu projede testleri çalıştır', 'aynı projesinde devam et', 'in this project run the tests', 'in the project add a file', 'open the project settings', 'testleri çalıştır']) {
    assert.equal(namesUnknownProject(projects, said), false, said)
  }
})

test('project names are listed once, without the home folder', () => {
  assert.deepEqual(projectNames(projects), ['Billing', 'team up phase 2x90', 'Deniz Market 3 Mart'])
})
