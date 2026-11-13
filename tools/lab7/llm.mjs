/**
 * 模型调用：降级链、限流、超时、重试、JSON 解析、用量统计都在这里。
 *
 * 三条限制都由程序执行，不靠提示词：
 *   1. 模型降级链：主模型超时或 5xx 时自动切下一个型号，整条链路不会因为
 *      某一个型号抖动而失败（MODEL_CHAIN 见 config.mjs）；
 *   2. 全局最小调用间隔：压住瞬时并发，撞上 429 再按退避重试；
 *   3. 单次超时：按型号取值，重推理模型单独放宽。
 */
import { LIMITS, MODEL_CHAIN, TIMEOUT_BY_MODEL, modelConfig } from './config.mjs'

let lastCallAt = 0

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function throttle() {
	const gap = Date.now() - lastCallAt
	if (gap < LIMITS.minCallGapMs) await sleep(LIMITS.minCallGapMs - gap)
	lastCallAt = Date.now()
}

/**
 * 单个型号的调用，含限流退避、5xx 重试、空内容重试。
 * @returns {Promise<{ok:true, text:string, usage:object, ms:number, model:string, attempts:number}
 *                 | {ok:false, code:string, message:string, ms:number, attempts:number}>}
 */
async function chatOnce(cfg, messages, { temperature, maxTokens, timeoutMs, model }) {
	const t0 = Date.now()

	let softAttempt = 0 // 超时 / 5xx / 空内容
	let rateAttempt = 0 // 429
	let routeAttempt = 0 // auto 路由抖动导致的 404
	let last = null

	while (true) {
		await throttle()
		const ctrl = new AbortController()
		const timer = setTimeout(() => ctrl.abort(), timeoutMs)
		try {
			const res = await fetch(cfg.baseUrl + '/chat/completions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
				body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens }),
				signal: ctrl.signal
			})

			if (res.status === 429) {
				// 限流：等一段时间再试，最多 LIMITS.rateRetries 次
				await res.text().catch(() => '')
				rateAttempt++
				if (rateAttempt > LIMITS.rateRetries) {
					return {
						ok: false,
						code: 'RATE_LIMITED',
						message: `连续 ${rateAttempt} 次 429，网关每分钟请求数已达上限`,
						ms: Date.now() - t0,
						attempts: rateAttempt
					}
				}
				await sleep(LIMITS.rateBackoffMs * rateAttempt)
				continue
			}

			if (!res.ok) {
				const body = (await res.text()).slice(0, 200)
				// auto 路由偶发「model is not found」，与请求内容无关，按抖动处理
				if (res.status === 404 && body.includes('model is not found') && routeAttempt < LIMITS.routeRetries) {
					routeAttempt++
					await sleep(1500 * routeAttempt)
					continue
				}
				last = {
					ok: false,
					code: res.status >= 500 ? 'MODEL_5XX' : 'MODEL_4XX',
					message: `HTTP ${res.status} ${body}`,
					ms: Date.now() - t0
				}
				if (res.status < 500 || softAttempt >= LIMITS.maxRetries) return { ...last, attempts: softAttempt + 1 }
				softAttempt++
				await sleep(1000 * softAttempt)
				continue
			}

			const json = await res.json()
			const msg = json.choices?.[0]?.message || {}
			const text = msg.content || ''
			if (!text.trim()) {
				// 个别型号会把 token 全花在思考上，content 为空
				last = {
					ok: false,
					code: 'MODEL_EMPTY',
					message: `content 为空（finish=${json.choices?.[0]?.finish_reason}）`,
					ms: Date.now() - t0
				}
				if (softAttempt >= LIMITS.maxRetries) return { ...last, attempts: softAttempt + 1 }
				softAttempt++
				continue
			}
			return {
				ok: true,
				text,
				usage: json.usage || {},
				ms: Date.now() - t0,
				model,
				attempts: softAttempt + rateAttempt + 1
			}
		} catch (e) {
			const aborted = e.name === 'AbortError'
			last = {
				ok: false,
				code: aborted ? 'MODEL_TIMEOUT' : 'MODEL_NETWORK',
				message: aborted ? `超过 ${timeoutMs} ms 未返回` : e.message,
				ms: Date.now() - t0
			}
			if (aborted && softAttempt < LIMITS.maxRetries) {
				softAttempt++
				continue
			}
			return { ...last, attempts: softAttempt + 1 }
		} finally {
			clearTimeout(timer)
		}
	}
}

/**
 * 对外入口：沿 MODEL_CHAIN 逐个尝试，第一个成功即返回。
 * 请求类错误（4xx，非路由抖动）不降级——换个型号也是同样的拒绝。
 */
export async function chat(messages, { temperature = 0, maxTokens = 800, timeoutMs = 0, model = '' } = {}) {
	const cfg = modelConfig()
	if (!cfg.ok) return { ok: false, code: 'NO_MODEL_CONFIG', message: cfg.reason, ms: 0, attempts: 0 }

	const chain = model ? [model] : MODEL_CHAIN
	const tried = []
	let firstFail = null

	for (let i = 0; i < chain.length; i++) {
		const m = chain[i]
		const limit = timeoutMs || TIMEOUT_BY_MODEL[m] || LIMITS.modelTimeoutMs
		const r = await chatOnce(cfg, messages, { temperature, maxTokens, timeoutMs: limit, model: m })
		if (r.ok) return { ...r, model: m, fallbackFrom: tried.length ? tried : undefined }
		tried.push({ model: m, code: r.code, message: r.message })
		if (!firstFail) firstFail = r
		if (r.code === 'MODEL_4XX') break
	}

	return { ...firstFail, code: firstFail?.code || 'MODEL_FAILED', tried }
}

/**
 * 带输出预算兜底的调用：content 为空说明预算被 reasoning 吃光，
 * 把预算翻倍再试一次（只翻一次，避免无限放大）。
 */
export async function chatStrict(messages, { maxTokens, ...rest } = {}) {
	const first = await chat(messages, { maxTokens, ...rest })
	if (first.ok || first.code !== 'MODEL_EMPTY') return first
	const second = await chat(messages, { maxTokens: maxTokens * 2, ...rest })
	return second
}

/**
 * 从模型输出里取 JSON。模型偶尔会套一层 ```json，或前后带一句解释，
 * 这里按「第一个 { 到最后一个 }」截取，失败则返回 null 交由上层判 SCHEMA_INVALID。
 */
export function parseJson(text) {
	if (!text) return null
	let s = text.trim()
	const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/)
	if (fence) s = fence[1].trim()
	const i = s.indexOf('{')
	const j = s.lastIndexOf('}')
	if (i < 0 || j <= i) return null
	try {
		return JSON.parse(s.slice(i, j + 1))
	} catch {
		return null
	}
}

/** 结构检查：只查「能不能用」，业务正确性交给 verify.mjs */
export function checkShape(obj, kind) {
	if (!obj || typeof obj !== 'object') return '输出不是 JSON 对象'
	if (kind === 'parse') {
		if (!Array.isArray(obj.ingredients)) return '缺少 ingredients 数组'
		if (obj.ingredients.some((x) => typeof x !== 'string')) return 'ingredients 含非字符串'
	}
	if (kind === 'select') {
		if (!Array.isArray(obj.dishes)) return '缺少 dishes 数组'
		for (const d of obj.dishes) {
			if (!d || typeof d.recipeId !== 'string') return 'dishes 项缺少 recipeId'
			if (typeof d.reason !== 'string' || !d.reason.trim()) return 'dishes 项缺少 reason'
		}
	}
	if (kind === 'raw') {
		if (!Array.isArray(obj.dishes)) return '缺少 dishes 数组'
		for (const d of obj.dishes) {
			if (!d || typeof d.name !== 'string') return 'dishes 项缺少 name'
		}
	}
	return null
}
