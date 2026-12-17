import { loadLocalSeed } from '../api/client.js'

/** 收藏和旧记录共享随应用发布的最新菜谱，复用统一的本地菜谱加载与缓存。 */
export function loadRecipeIngredientCatalog() {
	return loadLocalSeed()
}

/** 内置菜谱按 ID 与名称匹配更新，收藏状态等记录字段保留在调用方。 */
function ingredientKey(list) {
	return Array.isArray(list) ? list.map(item => String(item).trim()).filter(Boolean).join('|') : ''
}

export function resolveRecipeContent(recipe, catalog = []) {
	if (!recipe || recipe.source === 'custom') return recipe
	const id = recipe.recipeId || recipe.recipe_id || recipe._id
	const name = typeof recipe.name === 'string' ? recipe.name.trim() : ''
	const key = ingredientKey(recipe.ingredients)
	const details = Array.isArray(recipe.ingredientDetails) ? recipe.ingredientDetails : recipe.ingredient_details
	const hasDetails = Array.isArray(details) && details.length > 0
	const current = catalog.find(item => id && item.recipeId === id && item.name === recipe.name)
		|| catalog.find(item => name && item.name === name)
		|| (!hasDetails && key && catalog.find(item => ingredientKey(item.ingredients) === key))
	if (!current) return recipe
	return {
		...recipe,
		ingredients: current.ingredients,
		steps: current.steps,
		minutes: current.minutes,
		ingredientDetails: current.ingredientDetails
	}
}

/** 食材名称保留用于检索，准备清单使用独立的结构化用量。 */
export function getRecipeIngredients(recipe) {
	if (!recipe) return []
	const details = Array.isArray(recipe.ingredientDetails)
		? recipe.ingredientDetails
		: Array.isArray(recipe.ingredient_details) ? recipe.ingredient_details : []
	if (details.length) {
		return details.map((item) => ({
			name: item.name,
			quantity: `${item.amount} ${item.unit}`,
			note: [item.estimated ? '参考用量' : '', item.note].filter(Boolean).join(' · ')
		}))
	}
	return (recipe.ingredients || []).map((item) => {
		const text = String(item).trim()
		const match = text.match(/^(.+?)\s*(\d+(?:\.\d+)?\s*(?:毫升|千克|公斤|克|kg|ml|g|个|根|棵|块|片|瓣|只|条|颗|朵|张|罐|盒|袋|斤))(.*)$/i)
		return match
			? { name: match[1].trim(), quantity: match[2], note: match[3].trim() }
			: { name: text, quantity: '用量待补充', note: '' }
	})
}
