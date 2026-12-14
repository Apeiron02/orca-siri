import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from './config.mjs'
import { createFlows } from './flows.mjs'
import { createOrca, processRunner } from './orca.mjs'
import { createServer } from './server.mjs'
import { createSummarizer } from './summary.mjs'

const orcaBin = process.env.ORCA_BIN ?? join(process.env.LOCALAPPDATA, 'Programs/orca/resources/bin/orca.exe')
const claudeBin = process.env.CLAUDE_BIN ?? join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe')

const configPath = fileURLToPath(new URL('../config.json', import.meta.url))
const { token, host, port } = loadConfig(configPath)

const flows = createFlows({
  orca: createOrca({ run: processRunner(orcaBin, { keepOutputOnFailure: true }) }),
  summarize: createSummarizer({ run: processRunner(claudeBin, { timeout: 10_000, cwd: tmpdir() }) })
})
const server = createServer({
  token,
  ask: flows.ask,
  status: flows.status,
  onRequest: (line) => console.log(`${new Date().toLocaleTimeString('en-GB')} ${line}`)
})

server.on('error', (error) => {
  console.error(`The bridge could not listen on ${host}:${port}: ${error.message}`)
  console.error('Is Tailscale running?')
  process.exit(1)
})
server.listen(port, host, () => {
  console.log('Orca bridge is running. Enter these into the shortcut on your phone:')
  console.log(`  Address: http://${host}:${port}`)
  // The key is printed only to a terminal, so it stays out of redirected logs.
  console.log(`  Key:     ${process.stdout.isTTY ? token : `(see ${configPath})`}`)
})
