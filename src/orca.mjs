import { execFile } from 'node:child_process'

// No shell: dictated text can never be interpreted as a command.
export function processRunner(file, { timeout = 30_000, cwd, keepOutputOnFailure = false } = {}) {
  return (args, stdin) =>
    new Promise((resolve, reject) => {
      const child = execFile(file, args, { timeout, cwd, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
        // Orca writes its result to stdout even on a non-zero exit; Claude writes error text there.
        if (error && (!keepOutputOnFailure || error.killed || !stdout)) return reject(error)
        resolve(stdout)
      })
      child.stdin.on('error', () => {})
      child.stdin.end(stdin ?? '')
    })
}

// With these codes the request may have reached Orca and been accepted.
const OUTCOME_UNKNOWN = new Set(['runtime_timeout', 'runtime_unavailable', 'operation_unknown'])

const notSent = (message) => Object.assign(new Error(message), { notSent: true })

export function createOrca({ run }) {
  async function call(args) {
    const { ok, result, error } = JSON.parse(await run([...args, '--json']))
    if (!ok) {
      const message = error?.message ?? 'Orca request failed.'
      throw error?.code && !OUTCOME_UNKNOWN.has(error.code) ? notSent(message) : new Error(message)
    }
    return result
  }

  return {
    list: async () => (await call(['agent', 'list'])).agents,
    async send(id, text) {
      const result = await call(['agent', 'send', '--id', id, '--text', text])
      if (result.status !== 'accepted') throw notSent(result.message ?? 'Message not accepted.')
      return { requestId: result.receipt.requestId }
    },
    wait: (requestId, seconds) => call(['agent', 'wait', requestId, '--timeout', String(seconds)]),
    async lastReply(id) {
      const { state, entries } = await call(['agent', 'read', id, '--limit', '30'])
      const last = entries.findLast((e) => e.kind === 'message' && e.role === 'assistant')
      return { text: last?.text ?? null, state }
    }
  }
}
