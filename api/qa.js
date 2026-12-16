import { cloudCallsEnabled, isCloudHealthy, noteSuccess, noteFailure } from '../utils/cloudHealth.js'
import { apiBaseUrl, resolveApiUrl } from '../utils/media.js'

/** 浏览器经同域服务联网，App 和小程序经云函数联网。 */
export async function requestQa(body, timeoutMs = 70000) {
	let useHttp = false
	// #ifdef H5
	useHttp = import.meta.env?.VITE_LOCAL_MODE === 'true' || Boolean(import.meta.env?.DEV) ||
		import.meta.env?.VITE_QA_HTTP === 'true' || apiBaseUrl() || (typeof window !== 'undefined' &&
			['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname))
	// #endif
	if (useHttp) {
		return new Promise((resolve, reject) => {
			uni.request({
				url: resolveApiUrl('/api/qa'),
				method: 'POST',
				data: body,
				timeout: timeoutMs,
				success: (res) => {
					if (res.statusCode === 200 && typeof res.data?.ok === 'boolean') resolve(res.data)
					else reject(new Error('问答暂时不可用，请稍后重试'))
				},
				fail: () => reject(new Error('问答连接超时或网络不可用，请稍后重试'))
			})
		})
	}
	if (!cloudCallsEnabled() || !isCloudHealthy() ||
		typeof uniCloud === 'undefined' || typeof uniCloud.callFunction !== 'function') {
		throw new Error('问答暂时不可用，请稍后重试')
	}
	let timer
	try {
		const response = await Promise.race([
			uniCloud.callFunction({ name: 'ragQuery', data: body }),
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(new Error('问答响应超时，请稍后重试')), timeoutMs)
			})
		])
		if (typeof response?.result?.ok !== 'boolean') throw new Error('问答暂时不可用，请稍后重试')
		noteSuccess()
		return response.result
	} catch (error) {
		noteFailure(error, '[qa]')
		throw error
	} finally {
		clearTimeout(timer)
	}
}
