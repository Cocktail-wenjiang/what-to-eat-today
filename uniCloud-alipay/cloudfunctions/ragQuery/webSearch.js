'use strict'

const { isIP } = require('net')

const SEARCH_TIMEOUT = 8000
const MAX_RESULTS = 5

function publicUrl(value, { preserveHash = false } = {}) {
  if (typeof value !== 'string' || value.length > 2000) return ''
  try {
    const url = new URL(value)
    const hostname = url.hostname.toLowerCase()
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    if (isIP(hostname) || hostname.includes(':') || !hostname.includes('.')) return ''
    if (/(^|\.)(localhost|local|internal|test|invalid)$/.test(hostname)) return ''
    if (!preserveHash) url.hash = ''
    return url.href
  } catch {
    return ''
  }
}

/** 每轮查询保留上一条用户问题，帮助理解“它”“换一种”等追问。 */
function searchQuery(question, history) {
  const previous = history.filter((item) => item.role === 'user').slice(-1)
  return ['饮食 烹饪', ...previous.map((item) => item.content), question].join(' ').slice(-500)
}

function containsSecret(text, config) {
  return [config.apiKey, config.searchApiKey]
    .some((key) => typeof key === 'string' && key.length >= 8 && text.includes(key))
}

function normalizeResults(payload, config) {
  const seen = new Set()
  const results = []
  for (const item of payload.results) {
    if (!item || typeof item !== 'object') continue
    const url = publicUrl(item.url)
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 160) : ''
    const text = typeof item.content === 'string' ? item.content.trim().slice(0, 1800) : ''
    if (!url || !title || !text || seen.has(url)) continue
    if (containsSecret([title, url, text].join('\n'), config)) continue
    seen.add(url)
    results.push({ title, url, text, source: 'web' })
    if (results.length === MAX_RESULTS) break
  }
  return results
}

async function searchWeb(question, history, config, request) {
  if (!config.searchApiKey) return { status: 'not-configured', results: [] }
  try {
    const payload = await request(
      config.searchApiUrl || 'https://api.tavily.com/search',
      { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.searchApiKey },
      JSON.stringify({
        query: searchQuery(question, history),
        topic: 'general',
        search_depth: 'basic',
        max_results: MAX_RESULTS,
        include_answer: false,
        include_raw_content: false
      }),
      SEARCH_TIMEOUT
    )
    if (!payload || !Array.isArray(payload.results)) throw new Error('Invalid search response')
    const results = normalizeResults(payload, config)
    return { status: results.length ? 'searched' : 'empty', results }
  } catch {
    return { status: 'unavailable', results: [] }
  }
}

module.exports = { searchWeb, containsSecret, publicUrl, SEARCH_TIMEOUT }
