/**
 * 结果检查：模型给的菜名、用料、覆盖率一律不采信，全部用库内数据重算。
 *
 * 2.2 要求区分「哪些结果由程序检查、哪些需要人工判断」。这里只做程序能判的：
 * 菜是否真在候选里、忌口是否冲突、覆盖率是否达标、引用编号是否对得上。
 * 「理由写得是否切题」程序判不了，留给人（评测表里的『人工』列）。
 */
import { LIMITS } from './config.mjs'

export function verify(selected, cands, haveSet, avoid, version) {
	const issues = []
	const byId = new Map(cands.map((c, i) => [c.recipe.id, { ...c, cite: 'C' + (i + 1) }]))
	const avoidSet = new Set((avoid || []).map((a) => String(a).trim()).filter(Boolean))

	if (!Array.isArray(selected) || selected.length === 0) {
		issues.push({ code: 'EMPTY_SELECTION', detail: '模型没有给出任何菜' })
		return { ok: false, issues, dishes: [] }
	}
	if (selected.length > LIMITS.maxDishes) {
		issues.push({ code: 'TOO_MANY', detail: `给了 ${selected.length} 道，上限 ${LIMITS.maxDishes}` })
	}

	const dishes = []
	const seen = new Set()
	for (const d of selected) {
		const hit = byId.get(d.recipeId)
		if (!hit) {
			// 最常见的一类失败：模型凭印象编了一个库里没有的菜，或引用了候选外的菜
			issues.push({ code: 'NOT_IN_CANDIDATES', detail: `${d.recipeId} 不在候选集内` })
			continue
		}
		if (seen.has(hit.recipe.id)) {
			issues.push({ code: 'DUPLICATE', detail: `${d.recipeId} 重复` })
			continue
		}
		seen.add(hit.recipe.id)

		const conflict = hit.recipe.ingredients.filter((i) => avoidSet.has(i))
		if (conflict.length) {
			issues.push({ code: 'AVOID_CONFLICT', detail: `${hit.recipe.name} 含忌口食材 ${conflict.join('/')}` })
			continue
		}
		if (hit.coverage < LIMITS.minCoverage) {
			issues.push({ code: 'LOW_COVERAGE', detail: `${hit.recipe.name} 覆盖率 ${hit.coverage.toFixed(2)}` })
			continue
		}
		if (version === 'v2') {
			const cite = String(d.cite || '').replace(/[\[\]]/g, '').trim()
			if (!cite) issues.push({ code: 'CITATION_MISSING', detail: `${hit.recipe.name} 没有引用编号` })
			else if (cite !== hit.cite) issues.push({ code: 'CITATION_MISMATCH', detail: `${hit.recipe.name} 引用 ${cite}，应为 ${hit.cite}` })
		}

		dishes.push({
			id: hit.recipe.id,
			name: hit.recipe.name,
			minutes: hit.recipe.minutes,
			have: hit.have,
			missing: hit.missing,
			coverage: Number(hit.coverage.toFixed(3)),
			cite: hit.cite,
			reason: String(d.reason || '').trim()
		})
	}

	// 只要有一道可用就算可用：多给的那道不合格，去掉它而不是整单作废
	return { ok: dishes.length > 0, issues, dishes }
}
