import http from 'node:http'
import https from 'node:https'
import privacy from './aiPrivacy.cjs'

/** 密钥仅在服务端读取，前端只调用项目自己的接口。 */
export function createBudgetedChat({
	config, models, deadline = Date.now() + 52000, now = Date.now, transport = postJson
}) {
	const chain = models?.length ? models : [config.model].filter(Boolean)
	return async (messages, { maxTokens = 4000 } = {}) => {
		if (!config.apiKey || !config.baseUrl || !chain.length) {
			return { ok: false, code: 'NOT_CONFIGURED' }
		}
		for (const model of chain) {
			const left = deadline - now()
			if (left <= 0) break
			const started = now()
			try {
				const json = await transport(config, {
					model,
					messages: messages.map((message) => ({
						...message, content: privacy.redactPrivateText(message.content)
					})),
					temperature: 0, max_tokens: maxTokens,
					enable_thinking: false
				}, Math.min(20000, left))
				const text = json.choices?.[0]?.message?.content
				if (typeof text !== 'string' || !text.trim()) continue
				return { ok: true, text, usage: json.usage || {}, model, ms: now() - started }
			} catch (error) {
				// 认证错误换型号也无效，其他瞬时错误在剩余预算内尝试备用型号。
				if (error.status === 401 || error.status === 403) break
			}
		}
		return { ok: false, code: 'MODEL_UNAVAILABLE' }
	}
}

function postJson(config, body, timeout) {
	const url = new URL(config.baseUrl.replace(/\/+$/, '') + '/chat/completions')
	const data = JSON.stringify(body)
	const protocol = url.protocol === 'http:' ? http : https
	return new Promise((resolve, reject) => {
		let timer
		const req = protocol.request(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data),
				Authorization: `Bearer ${config.apiKey}`
			}
		}, (res) => {
			let text = ''
			res.setEncoding('utf8')
			res.on('data', (chunk) => {
				text += chunk
				if (text.length > 512000) req.destroy(new Error('Response too large'))
			})
			res.on('error', reject)
			res.on('end', () => {
				clearTimeout(timer)
				if (res.statusCode !== 200) {
					reject(Object.assign(new Error('Model unavailable'), { status: res.statusCode }))
					return
				}
				try { resolve(JSON.parse(text)) } catch { reject(new Error('Invalid JSON')) }
			})
		})
		timer = setTimeout(() => req.destroy(new Error('Model timeout')), timeout)
		req.on('error', (error) => { clearTimeout(timer); reject(error) })
		req.end(data)
	})
}
