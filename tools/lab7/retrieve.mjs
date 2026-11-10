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

export function loadSynonyms() {
	const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'synonyms.json')
	const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
	const map = {}
	for (const [k, v] of Object.entries(raw)) {
		if (k.startsWith('_')) continue
		map[k] = v
	}
	return map
}

/** 归一化：启用同义词时把别名换成库内标准名；未启用时原样返回 */
export function makeNormalizer(useSynonym) {
	const syn = useSynonym ? loadSynonyms() : {}
	return (name) => {
		const s = String(name || '').trim()
		if (!s) return ''
		return syn[s] || s
	}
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
 * 候选集：覆盖率与缺料数双门槛，按「覆盖率优先、用时次之」排序。
 * v1 只按覆盖率排；v2 加入用时与缺料惩罚（见 rank()）。
 */
export function candidates(haveSet, opts) {
	const { minCoverage, maxMissing, maxCandidates, version } = opts
	const rows = loadRecipes()
		.map((r) => scoreRecipe(r, haveSet))
		.filter((s) => s.need.length > 0)
		.filter((s) => s.coverage >= minCoverage && s.missingCount <= maxMissing)
		.map((s) => ({ ...s, score: rank(s, version) }))
		.sort((a, b) => b.score - a.score)
		.slice(0, maxCandidates)
	return rows
}

function rank(s, version) {
	if (version === 'v1') return s.coverage
	// v2：缺一样扣 0.15，超过 40 分钟按每 10 分钟扣 0.05 计入
	const penalty = s.missingCount * 0.15 + Math.max(0, s.recipe.minutes - 40) / 200
	return s.coverage - penalty
}

/** 把候选压成 prompt 里的一行，控制体积 */
export function candidateLine(s, index) {
	return `[C${index + 1}] ${s.recipe.id} ${s.recipe.name}｜${s.recipe.minutes}分钟｜已有:${s.have.join('/') || '无'}｜缺:${s.missing.join('/') || '无'}`
}

/**
 * 无 AI 基线 B0 的抽取方式：把输入按标点切开，用食材名做子串匹配。
 * 这是「不上模型」时最自然的做法，也是 v1 要超越的对象。
 */
export function extractBySubstring(text, useSynonym) {
	const norm = makeNormalizer(useSynonym)
	const names = new Set()
	for (const r of loadRecipes()) for (const i of r.ingredients) names.add(i)
	const hit = []
	for (const name of names) {
		if (name.length < 2) continue
		if (text.includes(name)) hit.push(norm(name))
	}
	return [...new Set(hit)]
}
