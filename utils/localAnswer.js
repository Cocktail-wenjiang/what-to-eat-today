/**
 * 离线问答兜底：云端不可用时，用本地菜谱库回答「这道菜怎么做」
 *
 * ## 为什么需要它
 *
 * 菜谱问答是唯一**必须**经过云函数的链路（模型密钥不能下发到客户端），
 * 而云函数受服务空间算力额度约束。额度一旦见底，整个空间停服，
 * 这条链路就直接失效——2026-10-24 起已经连续遇到两次。
 *
 * 但「答不了」里有一部分其实是「本来就有答案」：用户问的是**菜谱库里已有的菜**，
 * 而 `static/data/recipes.json` 随应用打包、断网也在。
 * 这类问题完全不需要模型参与，把食材和步骤原文给他就是答案。
 *
 * ## 边界：宁可漏，不能错
 *
 * 只在用户**明确点出菜名**时才兜底（菜名是问题的子串）。
 * 不做模糊匹配、不做关键词联想——问「佛跳墙」却回一篇红烧肉，
 * 比老实说「没查出来」更糟：用户会以为那就是他要的。
 *
 * 也不处理「我有土豆和鸡腿能做什么」这类问题：那属于推荐，不是问答，
 * 首页的推荐链路本来就不依赖云函数。
 */

import { loadLocalSeed } from '../api/client.js'

/** 兜底答案的正文上限，与线上提示词的「200 字以内」口径保持一致 */
const MAX_BODY = 220

/** 菜名至少两个字才参与匹配，避免单字菜名（如「蛋」）误命中一切 */
const MIN_NAME_LEN = 2

/**
 * 在本地菜谱里找出用户明确提到的菜。
 *
 * 多个候选时取**名字最长**的那个：名字越长越具体。
 * 例如「番茄炒蛋盖饭」和「番茄炒蛋」同时命中时，问句里出现的是前者就该答前者。
 *
 * @param {string} question 用户问题
 * @param {Array<object>} recipes 本地菜谱
 * @returns {object|null} 命中的菜谱；没有明确提到菜名时返回 null
 */
export function matchDish(question, recipes) {
	const text = String(question == null ? '' : question)
	if (!text || !Array.isArray(recipes)) return null

	let best = null
	for (const recipe of recipes) {
		const name = String(recipe && recipe.name ? recipe.name : '').trim()
		if (name.length < MIN_NAME_LEN) continue
		if (!text.includes(name)) continue
		if (!best || name.length > String(best.name).trim().length) best = recipe
	}
	return best
}

/**
 * 把一条菜谱压成一段可直接上屏的话。
 *
 * 只取前 3 步：兜底的目标是「先给点有用的」，不是替代模型组织语言。
 *
 * @param {object} recipe
 * @returns {string}
 */
export function composeAnswer(recipe) {
	const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients.filter(Boolean) : []
	const steps = Array.isArray(recipe.steps) ? recipe.steps.filter(Boolean) : []

	const parts = []
	if (ingredients.length) parts.push(`要用${ingredients.join('、')}`)
	if (steps.length) parts.push(steps.slice(0, 3).map((step, index) => `${index + 1}. ${step}`).join('；'))

	const body = parts.join('。').slice(0, MAX_BODY)
	const minutes = Number(recipe.minutes)
	return minutes > 0 ? `${body}（大概 ${minutes} 分钟）` : body
}

/**
 * 云端不可用时的本地回答。
 *
 * @param {string} question 用户问题
 * @returns {Promise<{title: string, text: string}|null>} 无可答内容时返回 null
 */
export async function findLocalAnswer(question) {
	let recipes = []
	try {
		recipes = await loadLocalSeed()
	} catch (error) {
		// 本地种子都读不到，说明是更底层的问题，交给上层显示失败提示
		return null
	}

	const dish = matchDish(question, recipes)
	if (!dish) return null

	const text = composeAnswer(dish)
	if (!text) return null

	return { title: String(dish.name).trim(), text }
}
