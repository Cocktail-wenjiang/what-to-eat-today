/**
 * 端到端主链路：用户输入 → 预处理 → 模型 → 程序检查 → 结果。
 *
 * 三种运行方式共用这一条链路，只是其中的「理解」与「取舍」换成了不同的实现，
 * 这样基线与原型面对的是同一批输入、同一套检查规则（2.5 的要求）：
 *   proto  v1/v2/v3 原型：模型抽食材 + 模型选菜 + 程序校验
 *   rule   基线 B0：子串匹配抽食材 + 规则排序选菜，全程不调模型
 *   raw    基线 B1：直接把原话交给模型，不给菜谱库
 *
 * 三条分支都在同一条 runProto 里：
 *   session.exclude 非空  → 「换一道」：跳过解析，复用上次需求，排除已给的菜后重排
 *   cfgV.pantry           → 用户声明没有的调料计入缺料
 *   cfgV.portion          → 数量不足单独提示，不判失败
 */
import { LIMITS, VERSIONS } from './config.mjs'
import { chatStrict, checkShape, parseJson } from './llm.mjs'
import { openLog, newTaskId } from './logger.mjs'
import { buildParseMessages, buildRawMessages, buildSelectMessages, PROMPT_VERSION } from './prompt.mjs'
import { candidateLine, candidates, extractBySubstring, loadRecipes, makeNormalizer } from './retrieve.mjs'
import { newSessionId, saveSession } from './session.mjs'
import { verify } from './verify.mjs'

/** 服务调用不需要落盘运行日志，避免在项目目录生成一次性输出文件 */
const NOOP_LOG = { file: '', write() {} }

/** 把模型给的 quantities 规整成 {食材: {qty, unit}}，非法项直接丢弃 */
function normQuantities(raw, normalizer) {
	const out = {}
	if (!raw || typeof raw !== 'object') return out
	for (const [k, v] of Object.entries(raw)) {
		if (!v || typeof v !== 'object') continue
		const qty = Number(v.qty)
		const unit = String(v.unit || '').trim()
		if (!Number.isFinite(qty) || qty <= 0 || !unit) continue
		out[normalizer(String(k).trim())] = { qty, unit }
	}
	return out
}

/**
 * 主链路：原型
 * @param {string} input 用户原话
 * @param {'v1'|'v2'|'v3'} version 策略版本
 * @param {{session?:object, reuseReq?:object}} opts 换一道时复用上次需求
 */
export async function runProto(input, version = 'v3', opts = {}) {
	const cfgV = VERSIONS[version]
	const callModel = opts.chat || chatStrict
	const taskId = newTaskId()
	const log = opts.persistSession === false ? NOOP_LOG : openLog(taskId)
	const t0 = Date.now()
	const rec = {
		taskId, variant: version, mode: 'proto', promptVersion: PROMPT_VERSION[version],
		input, modelCalls: 0, pt: 0, ct: 0, issues: [], dishes: [], req: null, candCount: 0,
		models: [], sessionId: opts.session?.id || newSessionId()
	}
	rec._t0 = t0
	log.write('run.start', {
		variant: version,
		promptVersion: PROMPT_VERSION[version],
		input,
		swap: Boolean(opts.reuseReq)
	})

	const norm = makeNormalizer(cfgV.synonym)

	// ---- 1. 预处理：口语 -> 结构化需求（换一道时复用上次结果，省一次调用）----
	let req = opts.reuseReq
	if (!req) {
		const messages = buildParseMessages(version, input)
		if (opts.previousReq) {
			messages[1].content = `上轮条件：${JSON.stringify(opts.previousReq)}\n本轮输入：${input}\n沿用未修改的条件，明确更换的食材以本轮为准，返回完整条件。`
		}
		const parseRes = await callModel(messages, { maxTokens: LIMITS.tokens.parse })
		rec.modelCalls++
		if (parseRes.ok) {
			rec.pt += parseRes.usage.prompt_tokens || 0
			rec.ct += parseRes.usage.completion_tokens || 0
			rec.models.push(parseRes.model)
			log.write('model.turn', {
				step: 'parse',
				model: parseRes.model,
				ms: parseRes.ms,
				usage: parseRes.usage,
				fallbackFrom: parseRes.fallbackFrom,
				text: parseRes.text.slice(0, 400)
			})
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

		const rawIngredients = parsed.ingredients.map((s) => String(s).trim()).filter(Boolean)
		const ingredients = [...new Set(rawIngredients.map(norm))]
		const avoid = [...new Set((parsed.avoid || []).flatMap((s) => {
			const name = String(s).trim()
			return [name, norm(name)]
		}).filter(Boolean))]
		req = {
			raw: rawIngredients,
			ingredients,
			avoid,
			servings: parsed.servings ?? null,
			maxMinutes: parsed.maxMinutes ?? null,
			// v3 新增：数量与「家里没有的调料」
			quantities: cfgV.portion ? normQuantities(parsed.quantities, norm) : {},
			noPantry: cfgV.pantry ? (parsed.noPantry || []).map((s) => norm(String(s).trim())).filter(Boolean) : [],
			needsMore: Boolean(parsed.needsMore),
			outOfScope: Boolean(parsed.outOfScope),
			question: parsed.question || '',
			scopeReason: parsed.scopeReason || ''
		}
	}
	rec.req = req

	// ---- 2. 前置判断：信息不足 / 超出范围，先于检索 ----
	if (cfgV.guard) {
		if (req.outOfScope) {
			log.write('guard.outOfScope', { reason: req.scopeReason || '' })
			return finish(rec, log, 'OUT_OF_SCOPE', { message: req.scopeReason || '这个问题超出本原型的能力范围' })
		}
		if (req.needsMore || req.ingredients.length === 0) {
			log.write('guard.needsMore', { question: req.question || '' })
			return finish(rec, log, 'INSUFFICIENT_INFO', {
				message: req.question || '没听出你手头有什么食材，说说冰箱里有什么？'
			})
		}
	}

	// ---- 3. 检索候选 ----
	const haveSet = new Set(req.ingredients)
	const pantryOut = new Set(req.noPantry || [])
	const all = candidates(haveSet, {
		...LIMITS,
		version,
		pantryOut,
		haveQty: req.quantities || {},
		portion: Boolean(cfgV.portion),
		...(opts.strictConstraints ? {
			avoid: req.avoid, maxMinutes: req.maxMinutes,
			exclude: opts.session?.exclude || []
		} : {})
	})

	// 换一道：把上次已经给过的菜排除，再取前 N 条
	const excluded = new Set(opts.session?.exclude || [])
	const cands = all.filter((c) => !excluded.has(c.recipe.id))
	rec.candCount = cands.length
	log.write('retrieve', {
		ingredients: req.ingredients,
		pantryOut: [...pantryOut],
		candCount: cands.length,
		excluded: [...excluded],
		top: cands.slice(0, 3).map((c) => `${c.recipe.id}:${c.recipe.name}`)
	})

	if (!cands.length) {
		if (opts.reuseReq) {
			// 换一道换到没有候选：说明候选已被给完，不是「库里没有」
			return finish(rec, log, 'NO_MORE', { message: '这道菜的替代品暂时没有了，换个食材或口味再试试。' })
		}
		if (cfgV.guard) {
			return finish(rec, log, 'NO_MATCH', {
				message: `库里没有能用「${req.ingredients.join('、')}」做出来的菜，换几样食材再试试。`
			})
		}
		// v1 没有这条出口：即使候选为空也继续让模型选，用来暴露问题
		log.write('retrieve.empty', { note: 'v1 无空候选出口，继续调用模型' })
	}

	// ---- 4. 模型在候选里做取舍 ----
	const lines = cands.map((c, i) => candidateLine(c, i))
	const selRes = await callModel(buildSelectMessages(version, input, req, cands, lines), {
		maxTokens: LIMITS.tokens.select
	})
	rec.modelCalls++
	if (selRes.ok) {
		rec.pt += selRes.usage.prompt_tokens || 0
		rec.ct += selRes.usage.completion_tokens || 0
		rec.models.push(selRes.model)
		log.write('model.turn', {
			step: 'select',
			model: selRes.model,
			ms: selRes.ms,
			usage: selRes.usage,
			fallbackFrom: selRes.fallbackFrom,
			text: selRes.text.slice(0, 500)
		})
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
	const checked = verify(selected.dishes, cands, haveSet, req.avoid, version)
	rec.issues = checked.issues
	rec.dishes = checked.dishes
	rec.suggestions = checked.suggestions || []
	if (checked.message) rec.message = checked.message
	log.write('verify', {
		ok: checked.ok,
		issues: checked.issues,
		dishes: checked.dishes.map((d) => `${d.id}:${d.name}`),
		suggestions: rec.suggestions.map((d) => `${d.id}:${d.name}`)
	})

	if (!checked.ok) return finish(rec, log, 'VERIFY_FAILED')

	// 记下本次给出的菜（主菜单 + 备选），供「换一道」排除
	if (opts.persistSession !== false) saveSession({
		id: rec.sessionId,
		input,
		version,
		req,
		exclude: [
			...new Set([
				...(opts.session?.exclude || []),
				...rec.dishes.map((d) => d.id),
				...rec.suggestions.map((d) => d.id)
			])
		],
		updatedAt: new Date().toISOString()
	})

	return finish(rec, log, 'OK')
}

/** 基线 B0：全程不调模型 */
export function runRule(input, opts = {}) {
	const taskId = newTaskId()
	const log = opts.persistSession === false ? NOOP_LOG : openLog(taskId)
	const t0 = Date.now()
	const rec = {
		taskId, variant: 'B0', mode: 'rule', input, modelCalls: 0, pt: 0, ct: 0,
		issues: [], dishes: [], req: null, candCount: 0, models: []
	}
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
		portionShort: [],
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
	const rec = {
		taskId, variant: 'B1', mode: 'raw', input, modelCalls: 0, pt: 0, ct: 0,
		issues: [], dishes: [], req: null, candCount: 0, models: []
	}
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
	rec.models.push(res.model)
	log.write('model.turn', { step: 'raw', model: res.model, ms: res.ms, usage: res.usage, text: res.text.slice(0, 500) })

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
			portionShort: [],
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
	log.write('run.end', {
		status,
		dishes: rec.dishes.length,
		modelCalls: rec.modelCalls,
		pt: rec.pt,
		ct: rec.ct,
		models: rec.models
	})
	return rec
}
