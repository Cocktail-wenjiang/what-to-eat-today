/**
 * 表单条件的严格匹配统计。
 * 用于首页空状态建议：需要知道「放宽某个条件后到底能严格命中几条」，
 * 不能用带降级兜底的结果去算——那会放开口味限制，导致「口味改为不限」看上去没有任何增量。
 */
export function countStrictMatches(recipes, request) {
	const allergy = (request.allergy || '').trim()
	const preference = (request.preference || '').trim()
	const maxMinutes = Number(request.max_minutes)

	return (recipes || []).filter((r) => {
		if (Number(r.minutes) > maxMinutes) return false
		if (allergy) {
			const searchable = [...(r.ingredients || []), ...(r.tags || [])].join(' ')
			if (searchable.includes(allergy)) return false
		}
		if (preference !== '不限' && !(r.tags || []).includes(preference)) return false
		return true
	}).length
}