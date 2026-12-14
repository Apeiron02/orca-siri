import { LANGUAGES } from './languages.mjs'
import { fold, namesUnknownProject, pickSession, projectNames, sessionName } from './select.mjs'

const WAIT_SECONDS = 15

const isBlocked = (session) => session?.state === 'blocked' || session?.state === 'waiting'

export function createFlows({ orca, summarize, log = console.error }) {
  // The last send, shared by both languages. Without a requestId it is unknown whether it arrived.
  let lastSent = null

  const nameOf = (session, language) => sessionName(session, LANGUAGES[language].phrases.homeSession)

  // Reads the reply after the turn for this request is confirmed to be over.
  async function answer(id, name, language, lead = '') {
    const { phrases } = LANGUAGES[language]
    const reply = await orca.lastReply(id)
    if (reply.state === 'working') return phrases.newWork(name)
    if (reply.state !== 'done' || !reply.text) return `${name}: ${phrases.donePrefix}${phrases.readOnComputer}`
    return `${name}: ${lead}${await summarize(reply.text, language)}`
  }

  // A queued message's wait result does not always report an approval prompt ahead of it.
  async function blockedNow(id) {
    try {
      return isBlocked((await orca.list()).find((a) => a.orcaSessionId === id))
    } catch (error) {
      log(error)
      return false
    }
  }

  async function follow(id, name, requestId, language) {
    const { phrases } = LANGUAGES[language]
    const verdict = await orca.wait(requestId, WAIT_SECONDS)
    if (verdict.status === 'done') {
      return verdict.outcome === 'success' ? answer(id, name, language) : phrases.failed(name)
    }
    if (verdict.status === 'refused') return phrases.refused(name)
    if (verdict.status === 'timed_out') {
      if (verdict.blockedOn || (await blockedNow(id))) return phrases.needsPerson(name)
      return phrases.stillRunning(name)
    }
    return phrases.lost(name)
  }

  async function ask(said, language) {
    const { phrases, stopCommand, statusQuestion } = LANGUAGES[language]
    // A leading dash could be read as a command line flag.
    const text = said.trim().replace(/^-+/, '').trim()
    if (!text) return phrases.noInput
    if (stopCommand.test(fold(text))) return phrases.stopped
    if (statusQuestion.test(fold(text))) return status(language)
    let session
    try {
      const agents = await orca.list()
      if (namesUnknownProject(agents, text)) return phrases.unknownProject(projectNames(agents).join(', '))
      session = pickSession(agents, text, lastSent?.id)
    } catch (error) {
      log(error)
      return phrases.unreachable
    }
    if (!session) return phrases.noChat
    const id = session.orcaSessionId
    const name = nameOf(session, language)

    let requestId
    try {
      ;({ requestId } = await orca.send(id, text))
    } catch (error) {
      log(error)
      if (error.notSent) return phrases.refused(name)
      // The message may have been accepted; saying it again would run the task twice.
      lastSent = { id, requestId: null }
      return phrases.unsureSend(name)
    }
    lastSent = { id, requestId }
    return follow(id, name, requestId, language).catch((error) => {
      log(error)
      return phrases.lost(name)
    })
  }

  async function statusOfSent(session, name, language) {
    const { phrases } = LANGUAGES[language]
    if (!lastSent.requestId) {
      if (isBlocked(session)) return phrases.needsPerson(name)
      if (session.state === 'working') return phrases.working(name)
      return phrases.unsureDelivered(name)
    }
    // "done" in the list is not enough: a queued message is not in the history yet.
    const verdict = await orca.wait(lastSent.requestId, 1)
    if (verdict.status === 'done') {
      return verdict.outcome === 'success' ? answer(lastSent.id, name, language, phrases.donePrefix) : phrases.failed(name)
    }
    if (verdict.status === 'refused') return phrases.refused(name)
    if (verdict.status === 'timed_out') {
      return verdict.blockedOn || isBlocked(session) ? phrases.needsPerson(name) : phrases.working(name)
    }
    return phrases.unsureFinished(name)
  }

  async function status(language) {
    const { phrases } = LANGUAGES[language]
    try {
      const agents = await orca.list()
      const sent = agents.find((a) => a.orcaSessionId === lastSent?.id)
      if (sent) return await statusOfSent(sent, nameOf(sent, language), language)
      const session = pickSession(agents, '')
      if (!session) return phrases.noChat
      const name = nameOf(session, language)
      if (isBlocked(session)) return phrases.needsPerson(name)
      if (session.state === 'working') return phrases.working(name)
      const reply = await orca.lastReply(session.orcaSessionId)
      if (reply.state === 'working') return phrases.working(name)
      if (reply.state !== 'done') return phrases.unsureFinished(name)
      const summary = reply.text ? await summarize(reply.text, language) : phrases.readOnComputer
      return `${name}: ${phrases.donePrefix}${summary}`
    } catch (error) {
      log(error)
      return phrases.unreachable
    }
  }

  return { ask, status }
}
