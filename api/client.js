/**
 * 客户端数据接口
 *
 * 只保留仍在使用的两条能力：
 *  - parseNaturalLanguage() 调用 aiParseRequest 云函数，把「一句话需求」或「一张图」解析成表单字段；
 *  - loadLocalSeed() / ensureRecipePool() 读取随应用发布的本地菜谱数据（配置了独立后端时优先走 /api/recipes）；
 *  - 推荐历史仅保存在当前设备，不进入云数据库。
 *
 * 云端入口统一接入了 utils/cloudHealth.js 的熔断：
 * 配额耗尽进入长冷却，连续瞬时失败进入短冷却，成功一次立即恢复。
 */
import {
	cloudCallsEnabled,
	isCloudHealthy,
	noteSuccess,
	noteFailure,
	describeCloudState
} from '../utils/cloudHealth.js'
import { apiBaseUrl, normalizeRecipeImage, normalizeRecipeList } from '../utils/media.js'

const AI_PARSE_FUNCTION = 'aiParseRequest'
const LOCAL_HISTORY_KEY = 'eat-well-recommendation-history-v1'
/** 本机最多保留的推荐历史条数 */
export const LOCAL_HISTORY_LIMIT = 50
/**
 * AI 解析超时（毫秒）。
 *
 * 模型推理比普通云函数慢一个量级：文本 2.7 ~ 5.2 s，识图 3.9 ~ 22 s（延迟随推理长度与网关负载波动）。
 * 云端识图单次上限已提到 22 s，这里给到 32 s，留足冷启动与网关长尾的余量。
 *
 * ⚠️ 这个值必须**大于**云函数 aiParseRequest 自身的超时（package.json 的
 * cloudfunction-config.timeout = 28 s）。云函数按「内存 × 执行时长」计费，
 * 若客户端先超时，用户那边已经看到失败，云端还在继续跑、继续计费——
 * 那是纯浪费。改这里时务必同步检查云函数配置。
 */
const AI_PARSE_TIMEOUT_MS = 32000

/** 自定义错误类型，便于上层区分「网络不可用」与「业务校验失败」 */
export class ApiError extends Error {
	constructor(message, { type = 'unknown', channel = '', detail = '' } = {}) {
		super(message)
		this.name = 'ApiError'
		this.type = type // network | timeout | business | unknown
		this.channel = channel
		/** 仅供控制台排查的技术细节，不展示给用户 */
		this.detail = detail
	}
}

/**
 * 把用户的一句话（可选附带一张图）交给云端解析成表单字段。
 * 解析失败一律抛「用户能读懂」的说明，不暴露后端实现细节。
 *
 * 多轮对话：把最近的对话历史与**当前条件**一并送上，
 * 云端才能理解「再快一点」「换成素的」这类指代，并在此基础上做增量修改。
 * 两者都是可选且**非空才附加**——单轮场景请求体保持原样，不多传字段。
 *
 * @param {string} text 一句话需求，带图时可为空串
 * @param {{image?: string, history?: Array<{role:string,content:string}>, current?: object}} [options]
 *        image    data URL 或 http(s) 直链
 *        history  最近若干轮对话（role 只有 user / assistant）
 *        current  当前表单条件（servings / max_minutes / preference / allergy）
 */
export async function parseNaturalLanguage(text, options = {}) {
	const value = String(text || '').trim()
	const image = typeof options.image === 'string' ? options.image : ''
	if (!value && !image) throw new ApiError('请先说说你今天想吃什么', { type: 'business' })
	if (!cloudReady()) {
		throw new ApiError('这会儿没解析出来，你可以直接在下面填条件', { type: 'network' })
	}
	// 云端已知不可用（额度耗尽 / 连续失败）时**不再发起请求**：
	// AI 路径单次就要 3~5 GBs，是普通查询的一个量级之上，
	// 明知会失败还去撞一次，等于白烧一次额度、白等一个超时。
	if (!isCloudHealthy()) {
		throw new ApiError('这会儿没解析出来，你可以直接在下面填条件', {
			type: 'network',
			detail: describeCloudState()
		})
	}
	const data = { text: value }
	// 仅在带图时才附加字段，避免纯文本请求白白撑大请求体
	if (image) data.image = image
	// 历史与当前条件同样按需附加：历史为空数组时不传，
	// 保证「首轮对话」与改造前的单轮请求完全一致
	if (Array.isArray(options.history) && options.history.length) {
		data.history = options.history
	}
	if (options.current && typeof options.current === 'object') {
		data.current = options.current
	}
	let res
	try {
		res = await withTimeout(
			uniCloud.callFunction({ name: AI_PARSE_FUNCTION, data }),
			AI_PARSE_TIMEOUT_MS,
			image ? '图片识别' : 'AI 解析'
		)
		noteSuccess()
	} catch (error) {
		// 统一交给熔断模块判定：配额耗尽进长冷却，超时/网络进短冷却
		const kind = noteFailure(error, '[ai-parse]')
		if (error instanceof ApiError) throw error
		throw new ApiError(
			kind === 'quota' ? '这会儿没解析出来，你可以直接在下面填条件' : '网络似乎不太顺畅，请稍后重试',
			{
				type: kind === 'quota' ? 'network' : 'timeout',
				detail: `${error?.errMsg || error?.message || error}`
			}
		)
	}
	const payload = res?.result
	if (!payload) {
		throw new ApiError('这会儿没解析出来，你可以直接在下面填条件', { type: 'business' })
	}
	if (payload.error) throw new ApiError(payload.error, { type: 'business' })
	/**
	 * 关键词兜底是「静默降级」——用户看到的是正常回话，但那是本地正则匹配出来的，
	 * 不是模型理解的。表现就是「AI 好像听不懂我说什么」。
	 * 界面不该暴露这个差别，控制台必须说清楚，否则排查时会误以为是模型能力问题。
	 */
	if (payload.source === 'keyword-fallback' && payload.fallbackReason === 'model-unavailable') {
		console.warn(
			'[ai-parse] 已降级为关键词解析（模型未生效）：',
			'云函数没读到密钥或模型调用失败。到 uniCloud 控制台 → 该空间 → aiParseRequest → 环境变量，',
			'配置 DASHSCOPE_API_KEY（或 AI_API_KEY）/ AI_API_URL，或确认 config.local.js 已随函数上传'
		)
	}
	return payload
}

/**
 * 给 Promise 加超时保护，避免服务不可达时长时间挂起。
 * 超时对用户只呈现一句通用说明；`label` 与耗时写入 detail，供控制台排查。
 */
function withTimeout(promise, ms, label) {
	let timer
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(
			() =>
				reject(
					new ApiError('网络似乎不太顺畅，请稍后重试', {
						type: 'timeout',
						detail: `${label}超时（${ms}ms）`
					})
				),
			ms
		)
	})
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** 云空间是否可用（H5 端 uniCloud 会自动注入，小程序/App 端需在 App.vue init） */
function cloudReady() {
	if (!cloudCallsEnabled()) return false
	return typeof uniCloud !== 'undefined' && uniCloud && typeof uniCloud.callFunction === 'function'
}

// ============ 本地内置菜谱 ============

let localSeedCache = null

/**
 * 读取随项目一起打包的本地菜谱种子。
 * 各端路径差异：H5 用相对路径，小程序/App 用 static 目录。
 * 这里按平台分支，失败一律返回空数组（由上层给出友好提示）。
 */
export function loadLocalSeed() {
	if (localSeedCache?.length) return Promise.resolve(localSeedCache)

	const url = '/static/data/recipes.json'
	return new Promise((resolve) => {
		const loadLocalFile = () => {
			// eslint-disable-next-line no-undef
			uni.request({
				url,
				method: 'GET',
				success: (res) => {
					const list = normalizeRecipeList(Array.isArray(res.data) ? res.data : res.data?.recipes || [])
					localSeedCache = list
					resolve(list)
				},
				fail: () => resolve([])
			})
		}

		// 独立前端配置了后端时，菜谱数据和图片地址从后端读取。
		// 后端不可达时继续读本地种子，保证 HBuilderX 离线演示不白屏。
		if (!apiBaseUrl()) {
			loadLocalFile()
			return
		}
		// eslint-disable-next-line no-undef
		uni.request({
			url: `${apiBaseUrl()}/api/recipes`,
			method: 'GET',
			timeout: 8000,
			success: (res) => {
				const list = normalizeRecipeList(res.data?.recipes)
				if (list.length) {
					localSeedCache = list
					resolve(list)
					return
				}
				loadLocalFile()
			},
			fail: loadLocalFile
		})
	})
}

/** 菜谱数据归一到页面使用的驼峰字段 */
function mapRecipeRow(row) {
	return {
		recipeId: row.recipeId || row.recipe_id || row._id,
		name: row.name,
		ingredients: row.ingredients || [],
		ingredientDetails: row.ingredientDetails || [],
		steps: row.steps || [],
		minutes: row.minutes,
		tags: row.tags || [],
		// 菜品图路径（/static/images/recipes/R-0XX.jpg）；缺图时为空串，组件按无图渲染
		image: normalizeRecipeImage({ image: row.image || '' }).image,
		reason: row.reason || '',
		fitTags: row.fitTags || [],
		source: row.source || 'db'
	}
}

export function recordRecommendationHistory(request, response) {
	saveLocalHistory(request, response)
}

/** 推荐历史仅保存在当前设备，并限制为最近50条。 */
function saveLocalHistory(request, response) {
	try {
		const current = uni.getStorageSync(LOCAL_HISTORY_KEY)
		const history = Array.isArray(current) ? current : []
		const record = {
			id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			servings: request.servings,
			maxMinutes: request.max_minutes,
			preference: request.preference,
			allergy: request.allergy || '',
			recommendations: (response.recommendations || []).map((recipe) => ({ name: recipe.name })),
			mode: response.mode || 'rule-fallback',
			createdAt: Date.now()
		}
		uni.setStorageSync(LOCAL_HISTORY_KEY, [record, ...history].slice(0, LOCAL_HISTORY_LIMIT))
	} catch {
		// 本机存储不可用时不影响推荐结果。
	}
}

/** 历史读取不调用云端。 */
export async function requestHistory(limit = 10) {
	try {
		const history = uni.getStorageSync(LOCAL_HISTORY_KEY)
		return {
			list: Array.isArray(history) ? history.slice(0, Math.max(0, limit)) : [],
			channel: 'local'
		}
	} catch {
		return { list: [], channel: 'local' }
	}
}

let recipePoolCache = null

/**
 * 菜谱池（供首页统计、菜谱库、收藏与转盘使用）。
 * 基于随应用发布的本地菜谱数据构建并缓存。
 */
export async function ensureRecipePool() {
	if (recipePoolCache?.length) return recipePoolCache
	const rows = (await loadLocalSeed()).map(mapRecipeRow)
	if (rows.length) recipePoolCache = rows
	return rows
}