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
export const OUT_DIR = process.env.LAB7_OUTPUT_DIR || path.join(ROOT, 'output/lab7')
export const RUN_DIR = path.join(OUT_DIR, 'runs')

/** 评测集：固定编号，v1 与 v2 用同一批输入重复测试 */
export const CASES_FILE = path.join(ROOT, 'tools/lab7/eval/cases.json')

/**
 * 模型选择。
 *
 * 2026-11-17 起改用网关的 auto 路由（按用户要求）。auto 由网关侧挑当前可用的型号，
 * 好处是单一型号触发 rpm/tpm 限流时不会整条链路失败；代价是同一输入两次可能落到
 * 不同型号，结果不完全可复现，评测时需要在报告里注明。
 *
 * 保留一个具体型号作为兜底：auto 本身不可用（404/5xx）时仍能落到已知可用的型号。
 *
 * 2026-11-13 的选型实测（bench.mjs）仍然有效，用于解释兜底型号的来由：
 *   sensenova-6.8-flash       3.9 s + 7.3 s，JSON 合法，引用编号对得上  ← 兜底
 *   sensenova-6.8-flash-lite  5.2 s + 4.3 s，同样可用
 *   Qwen3.8-Flash-Next        6.6 s + 17.0 s，可用但慢
 *   glm-5.3-flash             两次调用均超 90 s 未返回，不采用
 */
export const MODEL_CHAIN = (process.env.LAB7_MODEL ? [process.env.LAB7_MODEL] : [
	'auto',
	'sensenova-6.8-flash'
])

/** 对外展示的主模型 */
export const MODEL = MODEL_CHAIN[0]

/**
 * 选型实测的候选模型清单（bench.mjs 使用）。
 * 只列网关 /models 实际返回、且属于文本对话的型号。
 */
export const BENCH_MODELS = [
	'sensenova-6.8-flash-lite',
	'sensenova-6.8-flash',
	'Qwen3.8-Flash-Next',
	'glm-5.3-flash',
	'kimi-k3',
	'longcat-2.5',
	'MiniMax-M3.1-Flash',
	'DeepSeek-V4.1-Flash'
]

/** 影响结果的主要参数，集中在此 */
export const LIMITS = {
	/**
	 * 单次模型调用超时。flash-lite 正常 3—6 s，长尾会到 15 s 以上；
	 * 给 20 s，超时不重试同一个型号，直接交给降级链的下一个。
	 */
	modelTimeoutMs: 20_000,
	/** 不重试同一个型号：重试的代价是再等一个完整超时，换型号更快 */
	maxRetries: 0,
	/**
	 * 网关有每分钟请求数上限。单次调用降到 4—6 s 后，
	 * 主动间隔只需压住瞬时并发，1.5 s 即可；撞上 429 仍按退避重试。
	 */
	minCallGapMs: 1_500,
	rateRetries: 5,
	rateBackoffMs: 8_000,
	/** auto 路由偶发 404 model is not found，属于路由抖动，单独给 3 次重试 */
	routeRetries: 3,
	/** 送入模型的候选菜谱条数上限。6 条已覆盖最优解，再多只会拉长 prompt */
	maxCandidates: 6,
	/** 一餐最多给几道菜 */
	maxDishes: 3,
	/** 候选门槛：食材覆盖率下限 */
	minCoverage: 0.5,
	/** 候选门槛：允许缺几样主料 */
	maxMissing: 2,
	/** 单次运行总时限 */
	totalDeadlineMs: 60_000,
	/**
	 * 输出预算。该网关把推理 token 也计入 max_tokens：预算给小了会出现
	 * 「finish_reason=length 且 content 为空」，给 1200 又可能被正文写满而截断。
	 * 实测 4000 时两段都能完整返回（实际用掉 200—900）。
	 */
	tokens: { parse: 4_000, select: 4_000, raw: 4_000 }
}

/** 降级链各型号的超时：备用型号给更宽的时间 */
export const TIMEOUT_BY_MODEL = {
	// auto 由网关挑型号，可能落到较慢的模型上，给足 40 s；超时仍会切到兜底型号
	auto: 40_000,
	'sensenova-6.8-flash': 25_000,
	'sensenova-6.8-flash-lite': 25_000,
	'Qwen3.8-Flash-Next': 30_000
}

/**
 * 常备调味料：默认不计入「缺料」。
 * 判断依据是「家里做饭默认有」——盐、油、生抽、醋、糖、水这类。
 * 若把它们算成缺失，几乎每道菜都会判为「做不了」，推荐结果没有意义。
 *
 * 这一份是**默认值**，不是硬编码的判断结果：用户说「生抽用完了」时，
 * 该项会被移出常备集合并计入缺料（见 pipeline.mjs 的 pantryOut）。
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

/**
 * 份量判定参数（v3 启用）。
 * 菜谱的用量从 steps 文本里解析（见 portions.mjs，510 条中 482 条可解析），
 * 用户口述的数量从 parse 结果里取。两者单位一致且用户数量低于需求时，
 * 记为「份量不足」，与「没有这样食材」分开提示。
 */
export const PORTION = {
	/** 用户数量低于需求这个比例才提示，避免「两个小的算一个大的」这类误报 */
	tolerance: 0.8,
	/** 可比较的单位：同一食材必须同单位才比较，跨单位一律不判 */
	units: ['个', '根', '棵', '把', '块', '片', '瓣', '只', '条', '颗', '朵', '张', '罐', '盒', '袋']
}

/** 读取网关配置；未配置时返回 ok:false，由 CLI 给出可执行的提示 */
export function modelConfig() {
	const cfg = readModelConfig()
	if (!cfg.ok) return cfg
	return { ...cfg, model: MODEL }
}

/**
 * 版本化的 Prompt 与检索策略，供三版对照。
 *   v1 初版：无归一、无引用、无出口
 *   v2 修订：同义词、引用、信息不足/超范围出口
 *   v3 加固：常备调料可配置、份量判定、缺料优先排序（关闭 v2 的遗留项）
 */
export const VERSIONS = {
	v1: { synonym: false, citation: false, guard: false, pantry: false, portion: false, label: '初版（第 1 周）' },
	v2: { synonym: true, citation: true, guard: true, pantry: false, portion: false, label: '修订版（第 2 周）' },
	v3: { synonym: true, citation: true, guard: true, pantry: true, portion: true, label: '加固版（第 2 周收尾）' }
}

