const TIMEOUT_MS = 60000
import { apiBaseUrl, normalizeRecipeList, resolveApiUrl } from '../utils/media.js'

/** H5从同域服务器调用；小程序/App通过同一份逻辑构建的mealPlan云函数调用。 */
export async function requestMealPlan(body) {
	let useHttp = false
	// #ifdef H5
	useHttp = import.meta.env?.VITE_LOCAL_MODE === 'true' || Boolean(import.meta.env?.DEV) || (typeof window !== 'undefined' &&
		['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname))
	// 自行部署H5时设置VITE_MEAL_PLAN_HTTP=true，并保留同域/api/meal-plan服务。
	if (import.meta.env?.VITE_MEAL_PLAN_HTTP === 'true' || apiBaseUrl()) useHttp = true
	// #endif
	if (useHttp) {
		return new Promise((resolve, reject) => {
			uni.request({
				url: resolveApiUrl('/api/meal-plan'), method: 'POST', data: body, timeout: TIMEOUT_MS,
				success: (res) => {
					if (res.statusCode === 200 && res.data?.status) {
						resolve({
							...res.data,
							recommendations: normalizeRecipeList(res.data.recommendations),
							dishes: normalizeRecipeList(res.data.dishes),
							suggestions: normalizeRecipeList(res.data.suggestions)
						})
					}
					else reject(new Error(res.data?.message || '这会儿没能选成菜，请稍后再试'))
				},
				fail: () => reject(new Error('选菜那边暂时没回应，请稍后再试'))
			})
		})
	}
	if (typeof uniCloud === 'undefined' || typeof uniCloud.callFunction !== 'function') {
		throw new Error('这会儿没能选成菜，请稍后再试')
	}
	let timer
	try {
		const response = await Promise.race([
			uniCloud.callFunction({ name: 'mealPlan', data: body }),
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(new Error('选菜有点慢，请稍后重试')), TIMEOUT_MS)
			})
		])
		if (!response?.result?.status) throw new Error('这会儿没能选成菜，请稍后再试')
		return {
			...response.result,
			recommendations: normalizeRecipeList(response.result.recommendations),
			dishes: normalizeRecipeList(response.result.dishes),
			suggestions: normalizeRecipeList(response.result.suggestions)
		}
	} catch {
		throw new Error('这会儿没能选成菜，请稍后再试')
	} finally { clearTimeout(timer) }
}
