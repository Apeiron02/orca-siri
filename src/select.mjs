// Compares Siri's text with workspace names, ignoring case and Turkish letter differences.
export function fold(text) {
  return (text ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c])
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Branch names come up in ordinary sentences ("merge into main"); they do not point at a session.
const GENERIC = new Set(['main', 'master', 'dev', 'develop'])

export function sessionName(row, fallback) {
  const workspace = fold(row.workspace)
  // Names like "~" cannot be read aloud.
  if (!workspace) return row.title || fallback
  if (GENERIC.has(workspace)) {
    return [row.repo, row.title || row.workspace].filter(Boolean).join(' ').replace(/[-_]+/g, ' ')
  }
  return row.workspace.replace(/[-_]+/g, ' ')
}

// A Turkish case ending typed without an apostrophe: "Billingde", "Markette".
const SUFFIX = '(?:de|da|te|ta|deki|daki|teki|taki)?'

// A sentence that opens by naming a project, e.g. "Falcon projesinde ..." or "in the falcon project ...".
const OPENS_WITH_PROJECT = [
  /^ (?:in|on) (?:the )?((?:[a-z0-9]+ ){1,3}?)project /,
  /^ ((?:[a-z0-9]+ ){1,3}?)(?:projesinde|projesine|projesindeki) /
]
// "this project", "bu projesinde": no name was given.
const NOT_A_NAME = new Set('a an the this that same current my our other bir bu su o ayni diger mevcut bizim benim onun'.split(' '))

const chatsByAge = (agents) =>
  agents.filter((a) => a.kind === 'chat' && a.orcaSessionId).sort((a, b) => b.updatedAt - a.updatedAt)

// Length of the most specific name of this chat that the sentence mentions; 0 if none.
function matchLength(chat, sentence) {
  let longest = 0
  const consider = (name, pattern) => {
    if (name.length > longest && new RegExp(pattern).test(sentence)) longest = name.length
  }
  for (const name of [chat.workspace, chat.repo, chat.title].map(fold)) {
    if (name && !GENERIC.has(name)) consider(name, ` ${name}${name.length >= 4 ? SUFFIX : ''} `)
  }
  // Long names are rarely said in full: "team up" for "team-up-phase-2x90".
  for (const words of [chat.workspace, chat.repo].map((name) => fold(name).split(' '))) {
    for (let count = 2; count < words.length; count++) {
      const start = words.slice(0, count).join(' ')
      consider(start, ` ${start}${SUFFIX} `)
    }
    const [first] = words
    // A single word is too common to count in the middle of a sentence.
    if (first.length >= 4 && !GENERIC.has(first)) {
      consider(first, `^ ${first}${SUFFIX} | ${first} (?:project|proje[a-z]*) `)
    }
  }
  return longest
}

export function pickSession(agents, said, previousId) {
  const chats = chatsByAge(agents)
  const sentence = ` ${fold(said)} `
  const previous = chats.find((a) => a.orcaSessionId === previousId)

  // The most specific name wins; on a tie the chat used last, then the newest.
  let best = null
  let bestLength = 0
  for (const chat of previous ? [previous, ...chats] : chats) {
    const length = matchLength(chat, sentence)
    if (length > bestLength) {
      best = chat
      bestLength = length
    }
  }
  // If no name was said, the conversation continues.
  return best ?? previous ?? chats[0] ?? null
}

// True when the sentence names a project that has no open chat, so it must not go elsewhere.
export function namesUnknownProject(agents, said) {
  const sentence = ` ${fold(said)} `
  const name = OPENS_WITH_PROJECT.map((pattern) => sentence.match(pattern)?.[1]).find(Boolean)
  if (!name || name.trim().split(' ').some((word) => NOT_A_NAME.has(word))) return false
  return !chatsByAge(agents).some((chat) => matchLength(chat, sentence) > 0)
}

export function projectNames(agents) {
  const repos = chatsByAge(agents).map((a) => a.repo).filter((repo) => fold(repo))
  return [...new Set(repos)].map((repo) => repo.replace(/[-_]+/g, ' '))
}
