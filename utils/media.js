/**
 * 前后端分离时的地址拼接。
 *
 * HBuilderX 本地运行不设置 VITE_API_BASE_URL 时，继续使用项目内的静态资源。
 * 独立部署前端时设置 VITE_API_BASE_URL，菜谱图会从后端 /media 读取。
 */
export function apiBaseUrl() {
	const value = import.meta.env?.VITE_API_BASE_URL
	return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''
}

export function resolveApiUrl(path) {
	const value = String(path || '')
	if (/^https?:\/\//i.test(value)) return value
	const base = apiBaseUrl()
	if (!base) return value
	return `${base}/${value.replace(/^\/+/, '')}`
}

export function resolveMediaUrl(image) {
	const value = String(image || '').trim()
	if (!value || value.startsWith('data:') || /^https?:\/\//i.test(value)) return value

	const match = value.match(/\/(?:static\/images\/recipes|media)\/([^/?#]+)$/)
	if (!match) return value

	const base = apiBaseUrl()
	return base ? `${base}/media/${encodeURIComponent(match[1])}` : value
}

export function normalizeRecipeImage(recipe) {
	if (!recipe || typeof recipe !== 'object') return recipe
	return { ...recipe, image: resolveMediaUrl(recipe.image) }
}

export function normalizeRecipeList(list) {
	return Array.isArray(list) ? list.map(normalizeRecipeImage) : []
}
