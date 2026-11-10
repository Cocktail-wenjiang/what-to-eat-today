/**
 * 实验7 原型配置
 *
 * 2.3 要求「模型名称、Prompt 和影响结果的主要参数集中放入配置文件」。
 * 本文件是唯一的配置入口：模型、超时、检索阈值、常备调料表、产物路径都在这里，
 * 业务代码不写死任何一项，改这里即可复现另一套参数。
 *
 * 密钥不落在本文件：复用 tools/agent/config.mjs 的读取顺序
 * （环境变量 > tools/agent/config.local.js > 云函数 config.local.js），
 * 三者都在 .gitignore 里。
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readModelConfig } from '../agent/config.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 只读数据源：510 条菜谱，与 App 首页用的是同一份 */
export const RECIPE_FILE = path.join(ROOT, 'static/data/recipes.json')

/** 产物目录：评测结果、单次运行日志、菜单 */
export const OUT_DIR = path.join(ROOT, 'output/lab7')
export const RUN_DIR = path.join(OUT_DIR, 'runs')

/** 评测集：固定编号，v1 与 v2 用同一批输入重复测试 */
export const CASES_FILE = path.join(ROOT, 'tools/lab7/eval/cases.json')

/**
 * 模型选择。
 * 2026-11-10 在同一网关、同一道「口语抽食材」题上实测（见 cli.mjs bench）：
 *   sensenova-6.8-flash-lite  5.9 s，直接给出 JSON，无 reasoning 占位
 *   glm-5.3-flash            23.1 s，300 token 全被 reasoning 吃掉，content 为空
 *   MiniMax-M3.1-Flash       82 s（16 token 上限时仍 finish_reason=length）
 *   DeepSeek-V4.1-Flash      单次调用超过 300 s 未返回
 * 一次评测要跑几十次调用，前两个都不可用。
 * 现按需求改为 step-5-preview。实测该模型是重推理模型：同一条选菜请求输出 1587 token，
 * 单次调用约 154 s；输出预算低于 1600 token 时 content 为空（finish_reason=length）。
 * 因此超时放宽到 240 s、输出预算给到 3000。换模型只改这一行，评测脚本不需要动。
 */
export const MODEL = process.env.LAB7_MODEL || 'step-5-preview'

/** 影响结果的主要参数，集中在此 */
export const LIMITS = {
	/**
	 * 单次模型调用超时。step-5-preview 单次约 154 s，超时必须大于它，
	 * 否则每一次调用都会被判超时；重试 1 次兜住真正的挂起。
	 */
	modelTimeoutMs: 240_000,
	/** 仅对超时/5xx 重试，且最多重试 1 次 */
	maxRetries: 1,
	/**
	 * 网关实测有每分钟请求数上限（429 rpm exhausted）。
	 * 3.5 s 间隔仍会撞限流，因此把主动间隔压到 12 s（约 5 次/分钟），
	 * 撞上 429 时再按 20 s 递增退避重试，最多 5 次。
	 */
	minCallGapMs: 12_000,
	rateRetries: 5,
	rateBackoffMs: 20_000,
	/**
	 * auto 路由偶发 404 model is not found（实测 5 次里出现 1 次），
	 * 属于网关路由抖动而非请求错误，单独给 3 次重试。
	 */
	routeRetries: 3,
	/** 送入模型的候选菜谱条数上限（控制 prompt 体积） */
	maxCandidates: 8,
	/** 一餐最多给几道菜 */
	maxDishes: 3,
	/** 候选门槛：食材覆盖率下限 */
	minCoverage: 0.5,
	/** 候选门槛：允许缺几样主料 */
	maxMissing: 2,
	/** 单次运行总时限 */
	totalDeadlineMs: 90_000,
	/**
	 * 输出预算。该模型是 reasoning 模型，content 之前会先花掉一部分 token 思考，
	 * 预算给小了会出现「finish_reason=length 且 content 为空」，实测 600 必空、2400 可用。
	 */
	tokens: { parse: 3_000, select: 3_000, raw: 2_500 }
}

/**
 * 常备调味料：不计入「缺料」。
 * 判断依据是「家里做饭默认有」——盐、油、生抽、醋、糖、水这类。
 * 若把它们算成缺失，几乎每道菜都会判为「做不了」，推荐结果没有意义。
 */
export const SEASONING = [
	'盐', '油', '橄榄油', '生抽', '老抽', '酱油', '醋', '香醋', '米醋', '糖', '白糖', '冰糖',
	'香油', '芝麻油', '黑胡椒', '白胡椒', '胡椒', '温水', '水', '清水', '凉水', '淀粉',
	'料酒', '蚝油', '鸡精', '味精', '辣椒油', '花椒油', '食用油', '玉米油', '花生油'
]

/**
 * 香辛辅料：按「常备」处理，缺了不算不可做；
 * 但用户若提到，计入覆盖率的加分项。葱姜蒜几乎出现在一半菜谱里，
 * 若按主料计缺失，「西红柿炒蛋」会因为缺一根葱被判为做不了。
 */
export const AROMATIC = ['葱', '小葱', '姜', '蒜', '干辣椒', '花椒', '香菜']

/** 读取网关配置；未配置时返回 ok:false，由 CLI 给出可执行的提示 */
export function modelConfig() {
	const cfg = readModelConfig()
	if (!cfg.ok) return cfg
	return { ...cfg, model: MODEL }
}

/** 版本化的 Prompt 与检索策略，供 v1/v2 对比 */
export const VERSIONS = {
	v1: { synonym: false, citation: false, guard: false, label: '初版（第 1 周）' },
	v2: { synonym: true, citation: true, guard: true, label: '修订版（第 2 周）' }
}
