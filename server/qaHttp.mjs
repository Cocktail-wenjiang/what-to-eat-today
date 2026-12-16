import rag from '../uniCloud-alipay/cloudfunctions/ragQuery/index.js'
import { readModelConfig } from './model-config.mjs'

/** 开发和预览服务共用饮食问答入口，模型与搜索密钥始终留在服务端。 */
export function qaPlugin({ env = process.env, getConfig } = {}) {
	const handler = rag.createHandler({
		getConfig: getConfig || (() => ({ ...rag.readConfig(env), ...readModelConfig(env) }))
	})
	let active = 0
	function install(server) {
		server.middlewares.use('/api/qa', async (req, res, next) => {
			if ((req.originalUrl || req.url || '').split('?')[0] !== '/api/qa') return next()
			res.setHeader('Content-Type', 'application/json; charset=utf-8')
			res.setHeader('Cache-Control', 'no-store')
			const reply = (status, error) => {
				res.statusCode = status
				res.end(JSON.stringify({ ok: false, error }))
			}
			if (req.method !== 'POST') return reply(405, 'method-not-allowed')
			try {
				if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
					return reply(403, 'invalid-origin')
				}
			} catch {
				return reply(403, 'invalid-origin')
			}
			if (active >= 2) return reply(429, 'busy')
			active++
			try {
				let raw = ''
				let oversized = false
				req.setEncoding('utf8')
				for await (const chunk of req) {
					if (oversized) continue
					raw += chunk
					if (Buffer.byteLength(raw) > 900 * 1024) {
						oversized = true
						raw = ''
					}
				}
				if (oversized) return reply(413, 'request-too-large')
				let body
				try { body = JSON.parse(raw) } catch {
					return reply(400, 'invalid-request')
				}
				const result = await handler(body)
				res.statusCode = ['empty-question', 'question-too-long', 'invalid-image'].includes(result.error) ? 400 : 200
				res.end(JSON.stringify(result))
			} catch {
				reply(503, 'service-unavailable')
			} finally {
				active--
			}
		})
	}
	return { name: 'qa-api', configureServer: install, configurePreviewServer: install }
}
