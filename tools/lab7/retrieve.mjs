/**
 * 检索层：把「用户手里的食材」映射到「库里能做的菜」。
 *
 * 这里没有向量检索——菜谱的 ingredients 是结构化字段，精确集合运算比语义相似度更可靠，
 * 也便宜：510 条菜谱建一次倒排索引不到 5 ms，不需要嵌入模型。
 * 模型只负责把口语说成食材清单、以及在候选里做取舍，不负责「记住有哪些菜」。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AROMATIC, RECIPE_FILE, SEASONING } from './config.mjs'

const SEASONING_SET = new Set(SEASONING)
const AROMATIC_SET = new Set(AROMATIC)

let _recipes = null

export function loadRecipes() {
	if (_recipes) return _recipes
	const raw = JSON.parse(fs.readFileSync(RECIPE_FILE, 'utf8'))
	const list = Array.isArray(raw) ? raw : raw.recipes || raw.data || []
	_recipes = list.map((r) => ({
		id: r.recipeId,
		name: r.name,
		ingredients: (r.ingredients || []).map((s) => String(s).trim()).filter(Boolean),
		minutes: Number(r.minutes) || 30,
		tags: r.tags || []
	}))
	return _recipes
}

export function normalize(name) {
	return String(name || '').trim()
}

/** 判断某食材是否属于「常备」，不计入缺失 */
function isStaple(name) {
	return SEASONING_SET.has(name) || AROMATIC_SET.has(name)
}

/**
 * 计算一道菜在给定食材下的匹配情况。
 * 口径写死在这里，模型给的覆盖率一律不采信（见 verify.mjs）。
 */
export function scoreRecipe(recipe, haveSet) {
	const need = recipe.ingredients.filter((i) => !isStaple(i))
	const staple = recipe.ingredients.filter((i) => isStaple(i))
	const have = need.filter((i) => haveSet.has(i))
	const missing = need.filter((i) => !haveSet.has(i))
	const stapleHit = staple.filter((i) => haveSet.has(i))
	// 分母至少为 1，避免「只需盐和水」这类菜谱出现 0/0
	const coverage = need.length ? have.length / need.length : 0
	return {
		recipe,
		have,
		missing,
		need,
		stapleHit,
		coverage,
		missingCount: missing.length
	}
}

/**
 * 候选集：覆盖率与缺料数双门槛，按覆盖率排序。
 */
export function candidates(haveSet, opts) {
	const { minCoverage, maxMissing, maxCandidates } = opts
	const rows = loadRecipes()
		.map((r) => scoreRecipe(r, haveSet))
		.filter((s) => s.need.length > 0)
		.filter((s) => s.coverage >= minCoverage && s.missingCount <= maxMissing)
		.map((s) => ({ ...s, score: s.coverage }))
		.sort((a, b) => b.score - a.score)
		.slice(0, maxCandidates)
	return rows
}

/** 把候选压成 prompt 里的一行，控制体积 */
export function candidateLine(s, index) {
	return `[C${index + 1}] ${s.recipe.id} ${s.recipe.name}｜${s.recipe.minutes}分钟｜已有:${s.have.join('/') || '无'}｜缺:${s.missing.join('/') || '无'}`
}

/**
 * 无 AI 基线 B0 的抽取方式：把输入按标点切开，用食材名做子串匹配。
 * 这是「不上模型」时最自然的做法，也是 v1 要超越的对象。
 */
export function extractBySubstring(text) {
	const names = new Set()
	for (const r of loadRecipes()) for (const i of r.ingredients) names.add(i)
	const hit = []
	for (const name of names) {
		if (name.length < 2) continue
		if (text.includes(name)) hit.push(name)
	}
	return [...new Set(hit)]
}
