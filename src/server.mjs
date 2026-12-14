import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { LANGUAGES } from './languages.mjs'

const MAX_BODY_BYTES = 4096

// "GET /status" → { language: 'en', action: 'status' }
const ROUTES = new Map(
  Object.entries(LANGUAGES).flatMap(([language, { routes }]) => [
    [`GET ${routes.hello}`, { language, action: 'hello' }],
    [`GET ${routes.status}`, { language, action: 'status' }],
    [`POST ${routes.ask}`, { language, action: 'ask' }]
  ])
)

const hash = (value) => createHash('sha256').update(value).digest()

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    // The rest is read and discarded so the 413 response can reach the client.
    if (size <= MAX_BODY_BYTES) chunks.push(chunk)
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8')
}

export function createServer({ token, ask, status, log = console.error, onRequest = () => {} }) {
  const expected = hash(`Bearer ${token}`)

  async function handle(req, res, language, action, reply) {
    const { phrases, fields, doneValue } = LANGUAGES[language]
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) {
      return reply(401, phrases.unauthorized)
    }
    if (action === 'hello') return reply(200, phrases.hello)
    if (action === 'status') return reply(200, await status(language))
    if (action === 'ask') {
      const body = await readBody(req)
      if (body === null) return reply(413, phrases.tooLong)
      let text
      try {
        text = JSON.parse(body)[fields.text]
      } catch {
        return reply(400, phrases.badRequest)
      }
      if (typeof text !== 'string') return reply(400, phrases.badRequest)
      const sentence = await ask(text, language)
      // The loop on the phone stops when this field is present.
      return reply(200, sentence, sentence === phrases.stopped ? { [fields.done]: doneValue } : undefined)
    }
    return reply(404, phrases.notFound)
  }

  return createHttpServer((req, res) => {
    res.on('finish', () => onRequest(`${req.method} ${req.url} ${res.statusCode}`))
    const { language = 'en', action } = ROUTES.get(`${req.method} ${req.url}`) ?? {}
    const reply = (code, sentence, extra) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ [LANGUAGES[language].fields.say]: sentence, ...extra }))
    }
    handle(req, res, language, action, reply).catch((error) => {
      log(error)
      reply(200, LANGUAGES[language].phrases.bridgeError)
    })
  })
}
