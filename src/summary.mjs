import { LANGUAGES } from './languages.mjs'

const MAX_INPUT = 6000

const args = (prompt) => ['-p', prompt, '--model', 'haiku', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--safe-mode']

function firstSentences(text) {
  const plain = text.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim()
  return plain.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ').slice(0, 300)
}

export function createSummarizer({ run, log = console.error }) {
  return async (text, language) => {
    try {
      const summary = (await run(args(LANGUAGES[language].summaryPrompt), text.slice(-MAX_INPUT))).trim()
      if (summary) return summary
    } catch (error) {
      log(`Could not summarize: ${error.message}`)
    }
    return firstSentences(text)
  }
}
