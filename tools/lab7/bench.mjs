#!/usr/bin/env node
/**
 * 模型选型实测：对「口语抽需求」和「候选内取舍」这两个真实任务，
 * 逐个模型测耗时、是否给出合法 JSON、内容是否可用。
 *
 * 用法：node tools/lab7/bench.mjs [模型1,模型2,...]
 * 不带参数时测 config.mjs 里 BENCH_MODELS 列出的那批。
 *
 * 选型结论写进 config.mjs 的 MODEL_CHAIN，本文件只负责出数据。
 */
import { BENCH_MODELS, LIMITS, modelConfig } from './config.mjs'
import { buildParseMessages, buildSelectMessages } from './prompt.mjs'
import { candidateLine, candidates } from './retrieve.mjs'
import { checkShape, parseJson } from './llm.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const INPUT = '冰箱里还有两个西红柿、三个鸡蛋和半根葱，晚上两个人吃，随便炒两个菜就行'

async function call(cfg, model, messages, maxTokens) {
	const t0 = Date.now()
	const ctrl = new AbortController()
	const timer = setTimeout(() => ctrl.abort(), 90_000)
	try {
		const res = await fetch(cfg.baseUrl + '/chat/completions', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
			body: JSON.stringify({ model, messages, temperature: 0, max_tokens: maxTokens }),
			signal: ctrl.signal
		})
		if (!res.ok) {
			const body = (await res.text()).slice(0, 160)
			return { ok: false, ms: Date.now() - t0, note: `HTTP ${res.status} ${body}` }
		}
		const j = await res.json()
		const ch = j.choices?.[0] || {}
		const text = ch.message?.content || ''
		return { ok: true, ms: Date.now() - t0, text, finish: ch.finish_reason, usage: j.usage || {} }
	} catch (e) {
		return { ok: false, ms: Date.now() - t0, note: e.name === 'AbortError' ? '超时 90 s' : e.message }
	} finally {
		clearTimeout(timer)
	}
}

function line(tag, model, r, kind) {
	if (!r.ok) return `${tag.padEnd(6)} ${model.padEnd(24)} ✗ ${String(r.ms).padStart(6)}ms  ${r.note}`
	const obj = parseJson(r.text)
	const shape = checkShape(obj, kind)
	const tok = `${r.usage.prompt_tokens || 0}/${r.usage.completion_tokens || 0}`
	let brief
	if (shape) brief = '结构不合格：' + shape
	else if (kind === 'parse') {
		brief = `ingredients=${JSON.stringify(obj.ingredients)} needsMore=${obj.needsMore} outOfScope=${obj.outOfScope}`
	} else {
		brief = `dishes=${obj.dishes.map((d) => d.recipeId + '/' + (d.cite || '-')).join(',')}`
	}
	return `${tag.padEnd(6)} ${model.padEnd(24)} ${String(r.ms).padStart(6)}ms  tok ${tok.padEnd(12)} ${brief}`
}

/**
 * @param {string[]} models 要测的型号
 * @param {(s:string)=>void} log 输出函数
 */
export async function runBench(models = BENCH_MODELS, log = console.log) {
	const cfg = modelConfig()
	if (!cfg.ok) {
		log('模型未配置：' + cfg.reason)
		return
	}

	// 与主链路同一条检索：先按 IN-01 的食材取候选，select 任务才有真实输入
	const haveSet = new Set(['番茄', '鸡蛋', '葱'])
	const cands = candidates(haveSet, { ...LIMITS, version: 'v3' })
	const lines = cands.map((c, i) => candidateLine(c, i))
	const req = { ingredients: ['番茄', '鸡蛋', '葱'], avoid: [], servings: 2, maxMinutes: null, quantities: {} }

	for (const model of models) {
		log(`\n===== ${model} =====`)
		const p = await call(cfg, model, buildParseMessages('v3', INPUT), LIMITS.tokens.parse)
		log(line('parse', model, p, 'parse'))
		await sleep(3000)
		const s = await call(cfg, model, buildSelectMessages('v3', INPUT, req, cands, lines), LIMITS.tokens.select)
		log(line('select', model, s, 'select'))
		await sleep(3000)
	}
}

// 作为脚本直接运行时才执行
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('bench.mjs')) {
	const models = (process.argv[2] || BENCH_MODELS.join(',')).split(',').map((s) => s.trim()).filter(Boolean)
	await runBench(models)
}
