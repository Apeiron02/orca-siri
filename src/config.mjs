import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'

// Tailscale addresses are in 100.64.0.0/10.
const TAILSCALE_IPV4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/

function tailscaleAddress(interfaces) {
  const found = Object.values(interfaces)
    .flat()
    .find((a) => a.family === 'IPv4' && TAILSCALE_IPV4.test(a.address))
  if (!found) throw new Error('No Tailscale address found. Is Tailscale running?')
  return found.address
}

export function loadConfig(path, interfaces = networkInterfaces()) {
  if (!existsSync(path)) {
    const fresh = { token: randomBytes(32).toString('hex'), host: tailscaleAddress(interfaces), port: 8765 }
    writeFileSync(path, `${JSON.stringify(fresh, null, 2)}\n`)
  }
  const config = JSON.parse(readFileSync(path, 'utf8'))
  if (!TAILSCALE_IPV4.test(config.host)) {
    throw new Error(`config.json: host ${config.host} is not a Tailscale (100.x) address.`)
  }
  if (typeof config.token !== 'string' || config.token.length < 32) {
    throw new Error('config.json: token must be at least 32 characters.')
  }
  return config
}
