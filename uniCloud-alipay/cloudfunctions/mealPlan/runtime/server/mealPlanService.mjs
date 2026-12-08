import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { runProto, runRule } from './meal-planner/pipeline.mjs'
import { loadRecipes } from './meal-planner/retrieve.mjs'

const OUT_OF_SCOPE_RE = /(一周|整周|七天|营养处方|血糖|糖尿病|减脂餐单|代买|下单|帮我买|采购|外卖)/
const FALLBACK_CONSTRAINT_RE = /(分钟|钟头|小时|限时|忌口|过敏|不[能可要想吃放加用含]|没有|用[光完]|没[了吃放加用]|忌食|避免|内做完)/

const MESSAGES = {
	OK: '按你手头的食材选好了，点菜名可以查看做法。',
	NEEDS_SUPPLIES: '目前没有食材和已知份量都满足的菜。下面这些需要补料或补足份量。',
	INSUFFICIENT_INFO: '你手头有哪些食材？也可以一起说人数、忌口和用时。',
	OUT_OF_SCOPE: '暂时只能根据现有食材选菜，还不能安排营养处方、整周食谱或代下单。',
	NO_MATCH: '菜谱库里没有同时满足这些食材、忌口和用时的菜。可以补充食材或调整条件。',
	NO_MORE: '这些条件下没有更多菜了。换几样食材或调整用时再试试。',
	VERIFY_FAILED: '这次选出的菜没有通过检查，请再试一次。',
	SCHEMA_INVALID: '这次没有读懂返回结果，请重试。',
	MODEL_FAILED: '选菜服务暂时没有响应，请稍后重试。',
	SESSION_EXPIRED: '这次对话已过期，请重新说说手头的食材。',
	INVALID_INPUT: '请用120字以内说说手头的食材。',
	BUSY: '正在处理其他选菜请求，请稍后再试。',
	DEGRADED: '选菜服务暂时不可用，先用规则匹配给你找了这几道，结果可能不如平时准。'
}

/** Web 和云函数使用同一条原型链路，签名上下文使换菜不依赖本机文件。 */
export function createMealPlanService({ chat, secret, now = Date.now } = {}) {
	const signingKey = secret || randomUUID()
	const sign = (value) => createHmac('sha256', signingKey).update(value).digest('base64url')
	const encode = (value) => {
		const body = Buffer.from(JSON.stringify({ ...value, expires: now() + 2 * 60 * 60 * 1000 })).toString('base64url')
		return `${body}.${sign(body)}`
	}
	const decode = (token) => {
		if (typeof token !== 'string' || token.length > 20000) return null
		const [body, signature, extra] = token.split('.')
		if (!body || !/^[A-Za-z0-9_-]+$/.test(body) ||
			!/^[A-Za-z0-9_-]{43}$/.test(signature || '') || extra) return null
		const expected = sign(body)
		if (signature.length !== expected.length ||
			!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null
		try {
			const value = JSON.parse(Buffer.from(body, 'base64url').toString())
			return value.expires > now() ? value : null
		} catch { return null }
	}
	const empty = (status) => ({
		status, message: MESSAGES[status], dishes: [], suggestions: [], canSwap: false, context: ''
	})

	const recipes = new Map(loadRecipes().map((r) => [r.id, r]))
	const enrich = (dish) => {
		const recipe = recipes.get(dish.id)
		if (!recipe) return null
		const incomplete = dish.missing.length > 0 || dish.portionShort.length > 0
		// 不把模型可能夸大的“够吃”理由覆盖到程序的缺料/份量结论上。
		const reason = incomplete
			? `用到${dish.have.join('、') || '部分现有食材'}，请先补充下方标出的食材或份量。`
			: `用到${dish.have.join('、')}，所列食材种类齐全；数量未说明时仍需按做法确认。`
		return {
			recipeId: recipe.id, name: recipe.name, minutes: recipe.minutes,
			ingredients: recipe.ingredients, steps: recipe.steps, tags: recipe.tags,
			image: `/static/images/recipes/${recipe.id}.jpg`,
			have: dish.have, missing: dish.missing, portionShort: dish.portionShort,
			coverage: dish.coverage, reason
		}
	}

	/**
	 * AI 不可用时的兜底：用 B0 规则链路（子串抽食材 + 覆盖率排序）出一版结果。
	 * 明确标注 degraded，前端据此提示「本次为规则匹配」，不把降级结果说成正常结果。
	 * 换菜依赖签名上下文，降级时没有可信条件可签，因此 canSwap 一律 false。
	 */
	const degrade = (input, reason, previousReq) => {
		if (OUT_OF_SCOPE_RE.test(input)) return empty('OUT_OF_SCOPE')
		// 规则只抽取当前文字中的食材，无法检查限制或继承上轮条件。
		if (previousReq || FALLBACK_CONSTRAINT_RE.test(input)) return {
			...empty('MODEL_FAILED'),
			message: '暂时无法核对你说的限制。请稍后再试，或手动按条件筛选。'
		}
		let rec
		try {
			rec = runRule(input)
		} catch (error) {
			console.warn('[meal-plan] 规则兜底也失败', error?.name || 'Error')
			return empty('MODEL_FAILED')
		}
		// 规则链路没有 guard：抽不出食材时，要区分「没说清」和「超出范围」，
		// 否则模糊输入与超范围请求都会被报成 NO_MATCH（E2E-03/04 暴露的缺陷）。
		const extracted = rec.req?.ingredients || []
		if (!extracted.length) {
			const status = input.includes('食谱') ? 'OUT_OF_SCOPE' : 'INSUFFICIENT_INFO'
			return { ...empty(status), degraded: true, degradedReason: reason }
		}
		const dishes = (rec.dishes || []).map(enrich).filter(Boolean)
		if (!dishes.length) return { ...empty('NO_MATCH'), degraded: true, degradedReason: reason }
		const ready = dishes.filter((d) => !d.missing.length && !d.portionShort.length)
		const rest = dishes.filter((d) => d.missing.length || d.portionShort.length)
		return {
			status: ready.length ? 'OK' : 'NEEDS_SUPPLIES',
			message: MESSAGES.DEGRADED,
			dishes: ready,
			suggestions: rest,
			canSwap: false,
			context: '',
			degraded: true,
			degradedReason: reason,
			request: rec.req ? {
				ingredients: rec.req.ingredients, servings: rec.req.servings,
				maxMinutes: rec.req.maxMinutes, avoid: rec.req.avoid
			} : null
		}
	}

	const handle = async (body = {}) => {
		if (!body || typeof body !== 'object' || Array.isArray(body)) return empty('INVALID_INPUT')
		const swap = body.action === 'swap'
		const text = typeof body.text === 'string' ? body.text.trim() : ''
		if ((!swap && !text) || text.length > 120) return empty('INVALID_INPUT')
		const previous = body.context ? decode(body.context) : null
		if ((body.context && !previous) || (swap && !previous?.req)) return empty('SESSION_EXPIRED')
		const session = { id: randomUUID(), exclude: swap ? previous.exclude : [] }
		let rec
		try {
			rec = await runProto(swap ? previous.input : text, 'v3', {
				chat, session, persistSession: false, strictConstraints: true,
				reuseReq: swap ? previous.req : undefined,
				previousReq: !swap ? previous?.req : undefined
			})
		} catch (error) {
			console.warn('[meal-plan] 请求未完成', error?.code || error?.name || 'Error')
			return swap ? empty('MODEL_FAILED') : degrade(text, 'MODEL_ERROR', previous?.req)
		}
		if (rec.status === 'MODEL_FAILED') {
			console.warn('[meal-plan] 模型不可用')
			return swap ? empty('MODEL_FAILED') : degrade(text, 'MODEL_UNAVAILABLE', previous?.req)
		}
		const selected = [...rec.dishes, ...(rec.suggestions || [])].map(enrich).filter(Boolean)
		const dishes = selected.filter((d) => !d.missing.length && !d.portionShort.length)
		const suggestions = selected.filter((d) => d.missing.length || d.portionShort.length)
		const status = rec.status === 'OK' && !dishes.length ? 'NEEDS_SUPPLIES' : rec.status
		const canSwap = status === 'OK' || status === 'NEEDS_SUPPLIES'
		const context = rec.req ? encode({
			input: swap ? previous.input : text, req: rec.req,
			exclude: [...new Set([...session.exclude, ...selected.map((d) => d.recipeId)])]
		}) : body.context || ''
		return {
			status, message: MESSAGES[status] || MESSAGES.MODEL_FAILED,
			dishes, suggestions, canSwap, context,
			request: rec.req ? {
				ingredients: rec.req.ingredients, servings: rec.req.servings,
				maxMinutes: rec.req.maxMinutes, avoid: rec.req.avoid
			} : null
		}
	}

	/**
	 * 对外入口：在结果上回传任务编号。
	 * 前端每次提交生成一个 MP-… 编号并随请求带上，服务端原样回传，
	 * 前端据此判定「这条结果属于哪一次提交」，交错任务时不会串写。
	 */
	return async (body = {}) => {
		const result = await handle(body)
		const taskId = body && typeof body.taskId === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(body.taskId)
			? body.taskId
			: ''
		return taskId ? { ...result, taskId } : result
	}
}
