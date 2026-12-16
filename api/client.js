/**
 * 统一接口客户端（uniCloud 双通道降级）
 *
 * ┌── 主通道 ── uniCloud 云函数 recommend     （云端计算）
 * ├── 降级一层 ─ 本地规则 + 菜谱云库          （云函数不可用，云库仍可读）
 * └── 降级二层 ─ 本地内置菜谱 JSON + 本地规则   （完全断网也能演示）
 *
 * 注：降级一层的菜谱来源已改为**本地打包数据**（见 PREFER_LOCAL_RECIPES），
 * 不再从云库拉取——那份数据与本地完全一致，拉取只是白烧 7 次云函数调用。
 * 推荐历史单独保存在当前设备，不进入云数据库。
 *
 * 这样设计的原因：
 *  - 云函数是「控制层-业务层-数据层」的标准链路，优先使用；
 *  - 直连数据库在云函数未部署时仍能读写云库；
 *  - 本地 JSON 保证断网时不出现白屏。
 *
 * ⚠️ 一个曾经写错、2026-10-24 被线上事故纠正的认知：
 * 「云库直连能在额度用尽时兜底」是**不成立的**。阿里云版 `uniCloud.database()`
 * 底层就是 `DCloud-clientDB` 这个云函数，额度耗尽时它同样返回
 * `FC invoke failed, resource exhausted`——两者会一起挂。
 * 所以真正的兜底只有本地种子那一层，云函数与云库直连必须视为**同一个故障域**。
 * 也正因如此，下面所有云端入口统一接入了 `utils/cloudHealth.js` 的熔断。
 *
 * 另有独立支线：parseNaturalLanguage() 调用 aiParseRequest 云函数，
 * 把「一句话需求」或「一张照片」解析成表单字段。它只负责回填，不参与推荐降级链路，
 * 解析失败时原表单推荐仍然可用（详见 useRecommendation.parseWithAI / parseWithImage）。
 */
import { cloudCallsEnabled } from '../utils/cloudHealth.js'
import { recommendByRules, dedupeRecipes } from './ruleEngine.js'
import {
	isCloudHealthy,
	noteSuccess,
	noteFailure,
	describeCloudState
} from '../utils/cloudHealth.js'
import { apiBaseUrl, normalizeRecipeImage, normalizeRecipeList, resolveApiUrl } from '../utils/media.js'

/** 云函数名 */
const CLOUD_FUNCTION = 'recommend'
const AI_PARSE_FUNCTION = 'aiParseRequest'
/** 云数据库集合名 */
const COLLECTION_RECIPES = 'recipes'
const LOCAL_HISTORY_KEY = 'eat-well-recommendation-history-v1'
const LOCAL_HISTORY_LIMIT = 50
/** 云函数调用超时（毫秒）—— 避免云空间不可达时页面无限等待 */
const TIMEOUT_MS = 8000
/**
 * AI 解析超时（毫秒）。
 *
 * 不能用 TIMEOUT_MS：模型推理比普通云函数慢一个量级。2026-10-24 换用
 * MiniMax-M3.1-Flash 后实测：文本 2.7 ~ 5.2 s，识图 3.9 ~ 22 s（该模型强制输出
 * 推理内容，延迟随推理长度与网关负载波动）。云端识图单次上限已提到 22 s，
 * 这里给到 32 s，留足冷启动与网关长尾的余量。
 *
 * ⚠️ 这个值必须**大于**云函数 aiParseRequest 自身的超时（package.json 的
 * cloudfunction-config.timeout = 28 s）。云函数按「内存 × 执行时长」计费，
 * 若客户端先超时，用户那边已经看到失败，云端还在继续跑、继续计费——
 * 那是纯浪费。改这里时务必同步检查云函数配置。
 */
const AI_PARSE_TIMEOUT_MS = 32000
/** 是否启用「数据库直连」这层降级（云空间不可用时会被自动跳过） */
const ENABLE_DB_DIRECT = true
/**
 * 菜谱池是否优先使用本地打包数据。
 *
 * **默认开启，这是本文件里省额度最直接的一处改动。**
 *
 * 菜谱是静态数据、随版本发布，云端那份只是同一批 510 条记录的副本。
 * 走云库要付出 **1 次 count + 6 次分页 = 7 次 clientDB 调用**，
 * 而每次 clientDB 调用都是一次独立的云函数 invoke（按 GBs 计费）；
 * 本地 `static/data/recipes.json` 已有全量数据，读一次只要几毫秒。
 * 换句话说：这 7 次调用换回来的数据与本地完全一致，属于纯浪费。
 *
 * 首页、菜谱库、我的页三处都会在冷启动时调 `ensureRecipePool()`，
 * 所以这项浪费是**每个用户每次冷启动都付一遍**的。
 *
 * 保留云端路径的理由：将来若菜谱改为「云端热更新、不随版本发布」，
 * 把这里改成 false 即可切回，调用方无需改动。
 */
const PREFER_LOCAL_RECIPES = true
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

// ============ 本地内置菜谱（离线兜底） ============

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

// ============ 通道 1：uniCloud 云函数 ============

async function recommendViaCloud(request) {
	if (!cloudReady()) {
		throw new ApiError('这会儿没能连上，请稍后重试', { type: 'network', channel: 'uniCloud' })
	}
	if (!isCloudHealthy()) {
		throw new ApiError('这会儿没能连上，请稍后重试', {
			type: 'network',
			channel: 'uniCloud',
			detail: describeCloudState()
		})
	}
	let res
	try {
		res = await withTimeout(
			uniCloud.callFunction({ name: CLOUD_FUNCTION, data: request }),
			TIMEOUT_MS,
			'云函数调用'
		)
		noteSuccess()
	} catch (error) {
		noteFailure(error, '[recommend]')
		throw error instanceof ApiError
			? error
			: new ApiError('这会儿没能连上，请稍后重试', {
					type: 'network',
					channel: 'uniCloud',
					detail: String(error?.errMsg || error?.message || error)
				})
	}
	const payload = res?.result
	if (!payload) {
		throw new ApiError('这会儿没能连上，请稍后重试', { type: 'business', channel: 'uniCloud' })
	}
	if (payload.error) {
		// 云端菜谱库为空（新空间未导数据）属于**可降级**的结构性故障，
		// 不能当业务错误抛给用户——本地有全量 510 条，直接换数据源即可。
		if (payload.code === 'EMPTY_LIBRARY') {
			throw new ApiError('云端菜谱库为空', {
				type: 'network',
				channel: 'uniCloud',
				detail: 'EMPTY_LIBRARY：云端库无数据，改用本地菜谱'
			})
		}
		// 参数校验失败属于业务错误，不应降级重试
		const msg =
			Array.isArray(payload.details) && payload.details.length
				? payload.details.map((d) => `${d.field}：${d.msg}`).join('；')
				: payload.error
		throw new ApiError(msg, { type: 'business', channel: 'uniCloud' })
	}
	return {
		id: payload.id ?? null,
		recommendations: enrichRecommendations(payload.recommendations || [], request),
		mode: payload.mode || 'recommend-cloud',
		channel: 'uniCloud'
	}
}

// ============ 通道 2：uniCloud 数据库直连 + 本地规则 ============
//
// ⚠️ 返回结构差异（官方文档 clientdb.html「database接口返回的数据结构多了一层result」）：
//   · 客户端 uniCloud.database()      → res.result.data / res.result.total / res.result.id
//   · 云函数端（服务端）uniCloud.database() → res.data        / res.total        / res.id
//   本文件跑在客户端，所以下面统一取 res.result.*；
//   云函数 recommend/index.js 跑在服务端，那边取的是 res.*，两者不能混用。

let cloudRecipeCache = null

/** uniCloud 单次查询默认上限 100，菜谱量已超过，需分批取全量 */
async function fetchCloudRecipes() {
	if (cloudRecipeCache?.length) return cloudRecipeCache

	// 本地优先：省掉 1 次 count + 6 次分页（共 7 次云函数 invoke），详见 PREFER_LOCAL_RECIPES
	if (PREFER_LOCAL_RECIPES) {
		const local = await loadLocalSeed()
		if (local.length) {
			cloudRecipeCache = local.map(mapRecipeRow)
			return cloudRecipeCache
		}
		// 本地种子缺失（打包异常）时才回落到云库，保证功能不因此中断
	}

	if (!cloudReady()) throw new ApiError('菜谱库暂时不可用', { type: 'network' })
	if (!isCloudHealthy()) throw new ApiError('菜谱库暂时不可用', { type: 'network', detail: describeCloudState() })

	const db = uniCloud.database()
	const coll = db.collection(COLLECTION_RECIPES)
	const countRes = await withTimeout(coll.count(), TIMEOUT_MS, '云库计数')
	const total = countRes?.result?.total || 0
	if (!total) throw new ApiError('菜谱库暂时不可用', { type: 'business' })

	const LIMIT = 100
	const list = []
	for (let skip = 0; skip < total; skip += LIMIT) {
		const res = await withTimeout(coll.skip(skip).limit(LIMIT).get(), TIMEOUT_MS, '云库读取')
		list.push(...(res?.result?.data || []))
	}
	cloudRecipeCache = list.map(mapRecipeRow)
	return cloudRecipeCache
}

/** 数据库下划线/`_id` 风格 -> 前端驼峰风格，统一在数据边界完成 */
export function mapRecipeRow(row) {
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

/**
 * 本次匹配命中的短标签（卡片上的小徽标）。
 * 与 buildRecipeReason 同源：标签是理由的拆解，保证「徽标」与「文案」不会互相矛盾。
 */
export function buildFitTags(recipe, request) {
	const fit = []
	const minutes = Number(recipe.minutes)
	const maxMinutes = Number(request.max_minutes)
	if (Number.isFinite(minutes) && Number.isFinite(maxMinutes) && minutes <= maxMinutes) {
		fit.push(`${minutes}分钟内`)
	}
	if (
		request.preference &&
		request.preference !== '不限' &&
		(recipe.tags || []).includes(request.preference)
	) {
		fit.push(request.preference)
	}
	if (request.allergy) fit.push(`无${request.allergy}`)
	return fit
}

export function buildRecipeReason(recipe, request) {
	const fit = buildFitTags(recipe, request)
	return fit.length
		? `适合这次安排：${fit.join('，')}。`
		: '这道菜步骤简单，适合按现在的时间安排。'
}

/**
 * 为结果补齐 reason / fitTags。
 * 云函数已生成时直接沿用（避免两端文案漂移），降级通道则由本地生成同样字段。
 */
function enrichRecommendations(list, request) {
	return dedupeRecipes(
		(list || []).map((recipe) => ({
			...recipe,
			fitTags:
				Array.isArray(recipe.fitTags) && recipe.fitTags.length
					? recipe.fitTags
					: buildFitTags(recipe, request),
			reason: recipe.reason || buildRecipeReason(recipe, request)
		}))
	)
}

async function recommendViaCloudDirect(request) {
	const recipes = await fetchCloudRecipes()
	if (!recipes.length) {
		throw new ApiError('菜谱库暂时不可用，请稍后重试', { type: 'business', channel: 'uniCloud-direct' })
	}
	const { recommendations, mode } = recommendByRules(recipes, request)
	const enriched = enrichRecommendations(recommendations, request)
	return { id: null, recommendations: enriched, mode, channel: 'uniCloud-direct' }
}

// ============ 通道 3：本地 JSON + 本地规则 ============

async function recommendViaLocal(request) {
	const recipes = await loadLocalSeed()
	if (!recipes.length) {
		throw new ApiError('菜谱数据暂时不可用，请稍后重试', { type: 'network', channel: 'local' })
	}
	// mode 由规则引擎给出（rule-match / rule-fallback），
	// 不能写死成「本地」——否则界面无法区分结果是否经过放宽。
	const { recommendations, mode } = recommendByRules(recipes, request)
	return {
		id: null,
		recommendations: enrichRecommendations(recommendations, request),
		mode,
		channel: 'local'
	}
}

async function recommendViaHttp(request) {
	return new Promise((resolve, reject) => {
		uni.request({
			url: resolveApiUrl('/api/recommend'),
			method: 'POST',
			data: request,
			timeout: TIMEOUT_MS,
			success: (res) => {
				const payload = res?.data
				if (res.statusCode === 200 && payload && !payload.error) {
					resolve({
						id: payload.id ?? null,
						recommendations: enrichRecommendations(payload.recommendations || [], request),
						mode: payload.mode || 'rule-match',
						channel: 'backend'
					})
					return
				}
				reject(new ApiError('这会儿没能连上，请稍后重试', { type: 'network', channel: 'backend' }))
			},
			fail: (error) =>
				reject(new ApiError('这会儿没能连上，请稍后重试', {
					type: 'network',
					channel: 'backend',
					detail: String(error?.errMsg || error?.message || error)
				}))
		})
	})
}

// ============ 对外统一接口 ============

/**
 * 获取推荐结果 —— 逐级降级，任一通道成功即返回。
 * 返回值携带 `degraded` / `channel` / `attempts`，仅供内部诊断，不向用户展示。
 */
async function getRecommendation(request) {
	const attempts = []
	if (apiBaseUrl()) {
		try {
			const result = await recommendViaHttp(request)
			return { ...result, degraded: false, attempts }
		} catch (err) {
			attempts.push({ channel: 'backend', reason: err?.detail || err?.message })
			console.warn('[channel] 独立后端不可用，改用本地规则：', err?.detail || err?.message)
		}
	}
	if (!cloudReady()) return { ...await recommendViaLocal(request), degraded: false, attempts }

	// 1) uniCloud 云函数
	try {
		const result = await recommendViaCloud(request)
		return { ...result, degraded: false, attempts }
	} catch (err) {
		if (err?.type === 'business') throw err // 业务校验失败直接抛给用户
		attempts.push({ channel: 'uniCloud', reason: err?.detail || err?.message })
		console.warn('[channel] 云函数不可用，尝试降级：', err?.detail || err?.message)
	}

	// 2) uniCloud 数据库直连
	if (ENABLE_DB_DIRECT) {
		try {
			const result = await recommendViaCloudDirect(request)
			return { ...result, degraded: true, attempts }
		} catch (err) {
			attempts.push({ channel: 'uniCloud-direct', reason: err?.detail || err?.message })
			console.warn('[channel] 云库直连不可用，尝试降级：', err?.detail || err?.message)
		}
	}

	// 3) 本地内置菜谱
	try {
		const result = await recommendViaLocal(request)
		return { ...result, degraded: true, attempts }
	} catch (err) {
		attempts.push({ channel: 'local', reason: err?.detail || err?.message })
	}

	throw new ApiError('网络似乎不太顺畅，请稍后重试', {
		type: 'network',
		channel: 'local'
	})
}

export async function requestRecommendation(request) {
	const result = await getRecommendation(request)
	saveLocalHistory(request, result)
	return result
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
			recommendations: (response.recommendations || []).slice(0, 3).map((recipe) => ({ name: recipe.name })),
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
/** 历史记录字段归一化 */
export function normalizeHistoryRow(row) {
	return {
		id: row._id,
		servings: row.servings,
		maxMinutes: row.max_minutes,
		preference: row.preference,
		allergy: row.allergy,
		recommendations: Array.isArray(row.recommendations) ? row.recommendations : [],
		mode: row.mode || 'rule-fallback',
		createdAt: row.created_at
	}
}

/**
 * 菜谱池（供 Hero 数字与空状态建议使用）。
 * 加载顺序：uniCloud 云库 → 本地种子。
 */
export async function ensureRecipePool() {
	try {
		return await fetchCloudRecipes()
	} catch (err) {
		console.warn('[pool] 云库不可用，改用本地种子：', err?.detail || err?.message)
		return await loadLocalSeed()
	}
}

/** uniCloud 是否已就绪（模块内部使用） */
export { cloudReady }
