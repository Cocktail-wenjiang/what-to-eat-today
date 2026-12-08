/**
 * 拍照识材客户端封装
 *
 * 链路：本地图片 → 压缩成 data URL → 云函数 visionRecipe（识图 + 联网检索 + 归纳）→ 固定结构
 *
 * 三件事只在这里做，页面不重复：
 *   1. **体积与编码**：复用 utils/image.js 的压缩与守卫，超过 600 KB 直接给可读提示，
 *      不把注定被云端拒绝的请求发出去（一次云函数调用就是一次资源消耗）；
 *   2. **超时**：云函数自身超时 55 s，客户端给 60 s，保持「云函数先收尾」的递增关系；
 *   3. **降级**：联网检索段依赖公开搜索页，被限流是常态。这时不把「搜不到」当失败，
 *      改用本地 510 条菜谱按食材覆盖率兜一道，并在结果里标明来源——
 *      用户要的是「这些食材能做什么」，而不是「联网搜索成功」这件事本身。
 */
import { toImageDataUrl } from '../utils/image.js'
import { loadLocalSeed } from './client.js'
import { cloudCallsEnabled, isCloudHealthy, noteSuccess, noteFailure, describeCloudState } from '../utils/cloudHealth.js'

const FN = 'visionRecipe'
/** 必须大于云函数 timeout（60 s），理由见 api/client.js 里 AI_PARSE_TIMEOUT_MS 的注释 */
const TIMEOUT_MS = 65000

/** 本地兜底最多给几道菜 */
const LOCAL_LIMIT = 3
/** 本地兜底的门槛：用到的食材占菜谱主料的比例 */
const LOCAL_MIN_COVERAGE = 0.5

function withTimeout(promise, ms) {
	let timer
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(Object.assign(new Error('这次处理有点慢，稍后再试试'), { type: 'timeout' })), ms)
	})
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * 把一张本地图片交给云端，返回固定结构的结果。
 *
 * @param {string} filePath 本地临时文件路径（choosePhoto 的返回值）
 * @param {string} [note] 用户补充说明，只用于检索式，不参与识图
 * @returns {Promise<object>} 云函数返回体（ok/status/ingredients/dishes/message/meta）
 */
export async function requestDishFromPhoto(filePath, note = '') {
	if (!cloudCallsEnabled() || typeof uniCloud === 'undefined' || typeof uniCloud.callFunction !== 'function') {
		throw Object.assign(new Error('拍照找菜这会儿用不了，先用手动条件吧'), { type: 'network' })
	}
	if (!isCloudHealthy()) {
		throw Object.assign(new Error('拍照找菜这会儿用不了，先用手动条件吧'), {
			type: 'network',
			detail: describeCloudState()
		})
	}

	const encoded = await toImageDataUrl(filePath)
	const data = { image: encoded.dataUrl }
	if (note) data.note = String(note).slice(0, 40)

	let res
	try {
		res = await withTimeout(uniCloud.callFunction({ name: FN, data }), TIMEOUT_MS)
		noteSuccess()
	} catch (error) {
		const kind = noteFailure(error, '[vision-recipe]')
		throw Object.assign(
			new Error(kind === 'quota' ? '拍照找菜这会儿用不了，先用手动条件吧' : '网络似乎不太顺畅，请稍后重试'),
			{ type: kind === 'quota' ? 'network' : 'timeout', detail: String(error?.errMsg || error?.message || error) }
		)
	}

	const payload = res?.result
	if (!payload) throw Object.assign(new Error('这次没识别出来，换张图再试试'), { type: 'business' })
	return payload
}

/**
 * 本地兜底：按食材覆盖率从 510 条菜谱里挑菜。
 *
 * 只在云端「联网那一段没拿到结果」时使用。判定标准与规则引擎同源（覆盖率），
 * 但不做口味/时间过滤——这一屏的输入只有食材，硬套口味条件会筛出「没有可做的菜」这种假结论。
 *
 * @param {Array<{name:string}>} ingredients
 * @returns {Promise<Array>} 与云端 dishes 同构的数组，source.title 标明来自本地库
 */
export async function fallbackDishesFromLocal(ingredients) {
	const names = (ingredients || []).map((item) => item.name).filter(Boolean)
	if (!names.length) return []
	const recipes = await loadLocalSeed()
	if (!recipes.length) return []

	const scored = []
	for (const recipe of recipes) {
		const main = (recipe.ingredients || []).filter(Boolean)
		if (!main.length) continue
		const have = main.filter((item) => names.some((name) => item.includes(name) || name.includes(item)))
		if (!have.length) continue
		const coverage = have.length / main.length
		if (coverage < LOCAL_MIN_COVERAGE) continue
		scored.push({ recipe, have, coverage })
	}
	scored.sort((a, b) => b.coverage - a.coverage)

	return scored.slice(0, LOCAL_LIMIT).map(({ recipe, have, coverage }) => ({
		name: recipe.name,
		minutes: Number(recipe.minutes) || null,
		difficulty: (recipe.steps || []).length > 6 ? '中等' : '简单',
		uses: have,
		steps: (recipe.steps || []).slice(0, 8),
		tips: `用到手边的 ${have.join('、')}，覆盖 ${Math.round(coverage * 100)}% 主料`,
		source: { title: '本地菜谱库', url: '' }
	}))
}
