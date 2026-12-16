/** 将文本输入拆成非空、去重后的条目。支持换行和中英文逗号。 */
export function splitDraftItems(value) {
	return String(value || '')
		.split(/[\n,，;；]/)
		.map((item) => item.trim())
		.filter(Boolean)
		.filter((item, index, list) => list.indexOf(item) === index)
}

export function validateRecipeDraft(draft = {}) {
	const errors = {}
	const name = String(draft.name || '').trim()
	const minutes = Number(draft.minutes)
	const ingredients = splitDraftItems(draft.ingredientsText)
	const steps = splitDraftItems(draft.stepsText)

	if (!name) errors.name = '请填写菜名'
	if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
		errors.minutes = '请填写 1–240 分钟'
	}
	if (!ingredients.length) errors.ingredientsText = '至少写一种食材'
	if (!steps.length) errors.stepsText = '至少写一步做法'

	return { valid: Object.keys(errors).length === 0, errors }
}

function compactTimestamp(value) {
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return String(Date.now())
	return date.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
}

export function createCustomRecipe(draft = {}, createdAt = new Date().toISOString()) {
	const tags = splitDraftItems(draft.tagsText)
	return {
		recipeId: `custom-${compactTimestamp(createdAt)}`,
		name: String(draft.name || '').trim(),
		minutes: Number(draft.minutes),
		ingredients: splitDraftItems(draft.ingredientsText),
		steps: splitDraftItems(draft.stepsText),
		tags: tags.length ? tags : ['自制'],
		image: String(draft.image || ''),
		source: 'custom',
		createdAt
	}
}
