/**
 * 端到端主链路：用户输入 → 预处理 → 模型 → 程序检查 → 结果。
 *
 * 三种运行方式共用这一条链路，只是其中的「理解」与「取舍」换成了不同的实现，
 * 这样基线与原型面对的是同一批输入、同一套检查规则（2.5 的要求）：
 *   proto  v1/v2 原型：模型抽食材 + 模型选菜 + 程序校验
 *   rule   基线 B0：子串匹配抽食材 + 规则排序选菜，全程不调模型
 *   raw    基线 B1：直接把原话交给模型，不给菜谱库
 */
import { LIMITS, VERSIONS } from './config.mjs'
import { chatStrict, checkShape, parseJson } from './llm.mjs'
import { openLog, newTaskId } from './logger.mjs'
import { buildParseMessages, buildRawMessages, buildSelectMessages, PROMPT_VERSION } from './prompt.mjs'
import { candidateLine, candidates, extractBySubstring, loadRecipes, makeNormalizer } from './retrieve.mjs'
import { verify } from './verify.mjs'

/** 主链路：原型 */
export async function runProto(input, version = 'v2') {
	const cfgV = VERSIONS[version]
	const taskId = newTaskId()
	const log = openLog(taskId)
	const t0 = Date.now()
	const rec = {
		taskId, variant: version, mode: 'proto', promptVersion: PROMPT_VERSION[version],
		input, modelCalls: 0, pt: 0, ct: 0, issues: [], dishes: [], req: null, candCount: 0
	}
	rec._t0 = t0
	log.write('run.start', { variant: version, promptVersion: PROMPT_VERSION[version], input })

	// ---- 1. 预处理：口语 -> 结构化需求 ----
	const parseRes = await chatStrict(buildParseMessages(version, input), { maxTokens: LIMITS.tokens.parse })
	rec.modelCalls++
	if (parseRes.ok) {
		rec.pt += parseRes.usage.prompt_tokens || 0
		rec.ct += parseRes.usage.completion_tokens || 0
		log.write('model.turn', { step: 'parse', ms: parseRes.ms, usage: parseRes.usage, text: parseRes.text.slice(0, 400) })
	} else {
		log.write('model.error', { step: 'parse', ...parseRes })
		return finish(rec, log, 'MODEL_FAILED', { error: parseRes })
	}

	const parsed = parseJson(parseRes.text)
	const shapeErr = checkShape(parsed, 'parse')
	if (shapeErr) {
		log.write('parse.invalid', { reason: shapeErr, raw: parseRes.text.slice(0, 300) })
		return finish(rec, log, 'SCHEMA_INVALID', { error: { code: 'SCHEMA_INVALID', message: shapeErr } })
	}

	const norm = makeNormalizer(cfgV.synonym)
	const rawIngredients = parsed.ingredients.map((s) => String(s).trim()).filter(Boolean)
	const ingredients = [...new Set(rawIngredients.map(norm))]
	const avoid = (parsed.avoid || []).map((s) => String(s).trim()).filter(Boolean)
	rec.req = { raw: rawIngredients, ingredients, avoid, servings: parsed.servings ?? null, maxMinutes: parsed.maxMinutes ?? null }

	// ---- 2. v2 的前置判断：信息不足 / 超出范围，先于检索 ----
	if (cfgV.guard) {
		if (parsed.outOfScope) {
			log.write('guard.outOfScope', { reason: parsed.scopeReason || '' })
			return finish(rec, log, 'OUT_OF_SCOPE', { message: parsed.scopeReason || '这个问题超出本原型的能力范围' })
		}
		if (parsed.needsMore || ingredients.length === 0) {
			log.write('guard.needsMore', { question: parsed.question || '' })
			return finish(rec, log, 'INSUFFICIENT_INFO', { message: parsed.question || '没听出你手头有什么食材，说说冰箱里有什么？' })
		}
	}

	// ---- 3. 检索候选 ----
	const haveSet = new Set(ingredients)
	const cands = candidates(haveSet, { ...LIMITS, version })
	rec.candCount = cands.length
	log.write('retrieve', { ingredients, candCount: cands.length, top: cands.slice(0, 3).map((c) => `${c.recipe.id}:${c.recipe.name}`) })

	if (!cands.length) {
		if (cfgV.guard) {
			return finish(rec, log, 'NO_MATCH', {
				message: `库里没有能用「${ingredients.join('、')}」做出来的菜，换几样食材再试试。`
			})
		}
		// v1 没有这条出口：即使候选为空也继续让模型选，用来暴露问题
		log.write('retrieve.empty', { note: 'v1 无空候选出口，继续调用模型' })
	}

	// ---- 4. 模型在候选里做取舍 ----
	const lines = cands.map((c, i) => candidateLine(c, i))
	const selRes = await chatStrict(buildSelectMessages(version, input, { ...rec.req, ingredients }, cands, lines), { maxTokens: LIMITS.tokens.select })
	rec.modelCalls++
	if (selRes.ok) {
		rec.pt += selRes.usage.prompt_tokens || 0
		rec.ct += selRes.usage.completion_tokens || 0
		log.write('model.turn', { step: 'select', ms: selRes.ms, usage: selRes.usage, text: selRes.text.slice(0, 500) })
	} else {
		log.write('model.error', { step: 'select', ...selRes })
		return finish(rec, log, 'MODEL_FAILED', { error: selRes })
	}

	const selected = parseJson(selRes.text)
	const selShapeErr = checkShape(selected, 'select')
	if (selShapeErr) {
		log.write('select.invalid', { reason: selShapeErr, raw: selRes.text.slice(0, 300) })
		return finish(rec, log, 'SCHEMA_INVALID', { error: { code: 'SCHEMA_INVALID', message: selShapeErr } })
	}

	// ---- 5. 程序检查：菜必须在候选内、忌口不得冲突、覆盖率重算 ----
	const checked = verify(selected.dishes, cands, haveSet, avoid, version)
	rec.issues = checked.issues
	rec.dishes = checked.dishes
	log.write('verify', { ok: checked.ok, issues: checked.issues, dishes: checked.dishes.map((d) => `${d.id}:${d.name}`) })

	if (!checked.ok) return finish(rec, log, 'VERIFY_FAILED')
	return finish(rec, log, 'OK')
}

/** 基线 B0：全程不调模型 */
export function runRule(input) {
	const taskId = newTaskId()
	const log = openLog(taskId)
	const t0 = Date.now()
	const rec = { taskId, variant: 'B0', mode: 'rule', input, modelCalls: 0, pt: 0, ct: 0, issues: [], dishes: [], req: null, candCount: 0 }
	rec._t0 = t0
	log.write('run.start', { variant: 'B0', input })

	const ingredients = extractBySubstring(input, false)
	rec.req = { raw: ingredients, ingredients, avoid: [], servings: null, maxMinutes: null }
	const haveSet = new Set(ingredients)
	const cands = candidates(haveSet, { ...LIMITS, version: 'v1' })
	rec.candCount = cands.length
	log.write('retrieve', { ingredients, candCount: cands.length })

	if (!cands.length) return finish(rec, log, 'NO_MATCH', { message: '没有匹配的菜' })

	rec.dishes = cands.slice(0, LIMITS.maxDishes).map((c) => ({
		id: c.recipe.id,
		name: c.recipe.name,
		minutes: c.recipe.minutes,
		have: c.have,
		missing: c.missing,
		coverage: Number(c.coverage.toFixed(3)),
		cite: '',
		reason: `含你提到的${c.have.slice(0, 3).join('、') || '食材'}`
	}))
	log.write('select.rule', { dishes: rec.dishes.map((d) => `${d.id}:${d.name}`) })
	return finish(rec, log, 'OK')
}

/** 基线 B1：直接调模型，不给菜谱库 */
export async function runRaw(input) {
	const taskId = newTaskId()
	const log = openLog(taskId)
	const t0 = Date.now()
	const rec = { taskId, variant: 'B1', mode: 'raw', input, modelCalls: 0, pt: 0, ct: 0, issues: [], dishes: [], req: null, candCount: 0 }
	rec._t0 = t0
	log.write('run.start', { variant: 'B1', input })

	const res = await chatStrict(buildRawMessages(input), { maxTokens: LIMITS.tokens.raw })
	rec.modelCalls++
	if (!res.ok) {
		log.write('model.error', res)
		return finish(rec, log, 'MODEL_FAILED', { error: res })
	}
	rec.pt += res.usage.prompt_tokens || 0
	rec.ct += res.usage.completion_tokens || 0
	log.write('model.turn', { step: 'raw', ms: res.ms, usage: res.usage, text: res.text.slice(0, 500) })

	const obj = parseJson(res.text)
	const shapeErr = checkShape(obj, 'raw')
	if (shapeErr) return finish(rec, log, 'SCHEMA_INVALID', { error: { code: 'SCHEMA_INVALID', message: shapeErr } })

	// B1 没有菜谱 id，只能按菜名回查库：查不到就是编的
	const lib = loadRecipes()
	const byName = new Map(lib.map((r) => [r.name, r]))
	rec.dishes = obj.dishes.slice(0, LIMITS.maxDishes).map((d) => {
		const hit = byName.get(String(d.name).trim())
		return {
			id: hit ? hit.id : null,
			name: String(d.name).trim(),
			inLib: Boolean(hit),
			minutes: hit ? hit.minutes : Number(d.minutes) || null,
			have: hit ? hit.ingredients : [],
			missing: [],
			coverage: null,
			cite: '',
			reason: String(d.reason || '')
		}
	})
	const inLib = rec.dishes.filter((d) => d.inLib).length
	rec.issues = inLib === 0 ? [{ code: 'NOT_IN_LIB', detail: '给出的菜名在 510 条库里都查不到' }] : []
	log.write('verify', { inLib, total: rec.dishes.length })
	return finish(rec, log, inLib ? 'OK' : 'HALLUCINATED')
}

function finish(rec, log, status, extra = {}) {
	rec.status = status
	rec.ms = Date.now() - (rec._t0 || Date.now())
	if (extra.message) rec.message = extra.message
	if (extra.error) rec.error = extra.error
	log.write('run.end', { status, dishes: rec.dishes.length, modelCalls: rec.modelCalls, pt: rec.pt, ct: rec.ct })
	return rec
}
