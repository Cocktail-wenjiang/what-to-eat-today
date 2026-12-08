/**
 * 云空间健康状态（客户端侧熔断）
 *
 * ## 为什么需要这个模块
 *
 * 2026-10-24 该阿里云服务空间的**云函数计算资源（GBs）耗尽**后，阿里云对每一次
 * invoke 都立即返回 `FC invoke failed, resource exhausted`。这类失败与「网络抖动」
 * 有本质区别：
 *
 *  - **结构性**：额度见底只能等月度重置或扩容，重试一万次也不会自愈；
 *  - **连带面广**：连 DCloud 内置的 `DCloud-clientDB` 也一起挂，说明是整个空间
 *    被限流，不是某个函数的问题；
 *  - **重试有代价**：用户每点一次推荐、每问一句话，都会触发一次注定失败的调用，
 *    把同一条错误刷满控制台，掩盖真正有用的日志。
 *
 * 因此这里维护一份**进程级**的健康状态，供所有调用云端的入口共用：
 * 命中配额耗尽 → 长冷却；连续瞬时失败 → 短冷却；成功一次 → 立即恢复。
 *
 * ## 冷却时长为什么不同
 *
 * - **配额耗尽 10 分钟**：额度恢复是运维动作（重置 / 扩容 / 换空间），
 *   不可能在几秒内自愈，短冷却只会造成无意义的反复试探。
 * - **瞬时失败 2 分钟**：网关长尾、冷启动抖动通常较快恢复，
 *   冷却太久会误伤正常用户。
 *
 * ## 边界
 *
 * 本模块**只做判定，不做请求**。调用方负责在发起请求前问一句
 * `isCloudHealthy()`，失败后回传 `noteFailure(err)`。
 * 这样 HTTP 细节仍留在各自的通道里，本模块不依赖 uniCloud 的任何 API。
 */

/** 配额耗尽后的冷却时长（毫秒） */
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000
/** 瞬时失败后的冷却时长（毫秒） */
const TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000
/** 连续多少次瞬时失败才熔断——偶发一次抖动不该让整个云端下线 */
const TRANSIENT_THRESHOLD = 2

/**
 * 阿里云 FC 在额度耗尽时的几种报错形态，实测都出现过：
 *  - `FC invoke failed, resource exhausted.`
 *  - `PrePayResourceExhausted`
 *  - `resource_exhausted`
 * 统一按「配额」处理。
 */
const QUOTA_PATTERN = /resource[\s_-]*exhausted|PrePayResourceExhausted|FC invoke failed/i
/** 瞬时失败：超时、网络不可达、5xx */
const TRANSIENT_PATTERN = /timeout|timed?\s*out|超时|network|fail(ed)? to fetch|ECONN|ETIMEDOUT|5\d\d/i

/** 冷却截止时间戳；0 表示健康 */
let cooldownUntil = 0
/** 本轮故障的类别：'' | 'quota' | 'transient' */
let lastKind = ''
/** 连续瞬时失败计数 */
let transientStreak = 0
/** 是否已经就本轮故障告警过（避免刷屏） */
let warned = false

/** 从各种错误形态里取出可匹配的文本 */
function errorText(error) {
	if (!error) return ''
	if (typeof error === 'string') return error
	const parts = [error.errMsg, error.message, error.detail, error.errCode]
	return parts.filter((part) => typeof part === 'string' && part).join(' ')
}

/**
 * 判定错误类别。
 * @returns {'quota'|'transient'|'other'}
 */
export function classifyCloudError(error) {
	const text = errorText(error)
	if (!text) return 'other'
	if (QUOTA_PATTERN.test(text)) return 'quota'
	if (TRANSIENT_PATTERN.test(text)) return 'transient'
	return 'other'
}

/**
 * 云端当前是否值得一试。
 *
 * 注意：这里**不检查** uniCloud 是否存在——那是调用方的事（各端注入时机不同）。
 * 本函数只回答「已知云端不可用吗」。
 */
// CLI H5 默认使用本地数据，避免请求未关联或他人的云空间。
export function cloudCallsEnabled(localMode = import.meta.env?.VITE_LOCAL_MODE) {
	return localMode !== 'true'
}

export function isCloudHealthy() {
	return Date.now() >= cooldownUntil
}

/** 当前是否处于「配额耗尽」冷却中（调用方可据此给出不同文案） */
export function isQuotaExhausted() {
	return lastKind === 'quota' && Date.now() < cooldownUntil
}

/** 剩余冷却秒数，供日志使用 */
export function cooldownSeconds() {
	const left = cooldownUntil - Date.now()
	return left > 0 ? Math.ceil(left / 1000) : 0
}

/** 供控制台排查的一句话状态描述 */
export function describeCloudState() {
	if (isCloudHealthy()) return '云端可用'
	return `${lastKind === 'quota' ? '配额耗尽' : '连续失败'}，剩余冷却 ${cooldownSeconds()} 秒`
}

/**
 * 读出运行时**实际**使用的云空间标识。
 *
 * ## 为什么必须有这个函数
 *
 * 换服务空间后最典型的坑是「配置都改了，请求还打在旧空间上」。这个故障的
 * 症状极具误导性：新空间用量 **0.00 GBs**，控制台却报旧空间的
 * `resource exhausted`——看起来像「新空间也超额了」，实际是压根没走到新空间。
 *
 * 而 H5 的 spaceId 由编译器 / HBuilderX 注入，**不写在任何源文件里**
 * （实测：CLI 构建产物 `dist/` 里连一个 spaceId 字符串都没有）。
 * 也就是说，光读代码永远无法判断请求打到哪。唯一可靠的办法，
 * 是让运行时自己把答案打出来。
 *
 * 数据来源是 uniCloud 实例的 `config`（内部字段，非公开 API）：
 * 取不到时返回空值并标记 `readable: false`，**绝不抛错**——
 * 诊断代码不能反过来把启动流程搞挂。
 *
 * @returns {{provider: string, spaceId: string, endpoint: string, readable: boolean}}
 */
export function describeCloudTarget() {
	const blank = { provider: '', spaceId: '', endpoint: '', readable: false }
	try {
		if (typeof uniCloud === 'undefined' || !uniCloud) return blank
		const config = uniCloud.config
		if (!config || typeof config !== 'object') return blank
		return {
			provider: String(config.provider || ''),
			spaceId: String(config.spaceId || ''),
			endpoint: String(config.endpoint || ''),
			readable: true
		}
	} catch (error) {
		return blank
	}
}

/**
 * 供日志用的一行描述。
 * 取不到时要说清楚「为什么取不到」，否则排查的人只能对着一行空白发呆。
 */
export function cloudTargetLine() {
	const target = describeCloudTarget()
	if (!target.readable) return '云空间：取不到（uniCloud 未注入，或 config 不可读）'
	if (!target.spaceId) return '云空间：已注入但无 spaceId（未关联服务空间）'
	return `云空间：${target.provider || '未知服务商'} / ${target.spaceId}`
}

/**
 * 记录一次成功：清空所有熔断状态。
 * 成功是最强的证据——哪怕上一秒还在冷却，只要能通就立刻恢复。
 */
export function noteSuccess() {
	cooldownUntil = 0
	lastKind = ''
	transientStreak = 0
	warned = false
}

/**
 * 记录一次失败，按类别决定是否进入冷却。
 *
 * @param {Error|string} error 原始错误
 * @param {string} [label] 日志前缀，便于定位是哪条通道挂的
 * @returns {'quota'|'transient'|'other'} 本次判定的类别
 */
export function noteFailure(error, label = '[cloud]') {
	const kind = classifyCloudError(error)
	if (kind === 'quota') {
		cooldownUntil = Date.now() + QUOTA_COOLDOWN_MS
		lastKind = 'quota'
		transientStreak = 0
		if (!warned) {
			warned = true
			console.warn(
				`${label} 云函数资源已耗尽（额度见底，${QUOTA_COOLDOWN_MS / 60000} 分钟内不再尝试云端）：`,
				errorText(error).slice(0, 160)
			)
		}
		return kind
	}
	if (kind === 'transient') {
		transientStreak += 1
		if (transientStreak >= TRANSIENT_THRESHOLD) {
			cooldownUntil = Date.now() + TRANSIENT_COOLDOWN_MS
			lastKind = 'transient'
			if (!warned) {
				warned = true
				console.warn(
					`${label} 连续 ${transientStreak} 次失败，暂停调用云端 ${TRANSIENT_COOLDOWN_MS / 60000} 分钟：`,
					errorText(error).slice(0, 160)
				)
			}
		}
		return kind
	}
	// 业务错误（参数校验失败等）与云端健康无关，不参与熔断
	return kind
}

/** 仅供测试：重置全部状态 */
export function __resetCloudHealth() {
	cooldownUntil = 0
	lastKind = ''
	transientStreak = 0
	warned = false
}
