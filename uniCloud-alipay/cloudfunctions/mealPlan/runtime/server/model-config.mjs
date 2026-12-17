/**
 * Agent 运行时配置
 *
 * 设计原则：**限制值全部是代码里的常量，不交给模型决定**。
 * 提示词只能"请求"，真正的边界由本文件 + harness 里的检查函数执行。
 *
 * 密钥读取优先级：环境变量 > server/config.local.js > 云函数的 config.local.js
 * 后两者都在 .gitignore 里（通配 config.local.js），不会入库；本文件不含任何密钥。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)

/** 项目根目录（server/ 往上一级） */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * 读取模型网关配置。
 * 找不到任何一份配置时返回 `{ok:false, reason}`，由调用方给出可执行的提示，
 * 而不是抛一个 "Cannot read property of undefined"。
 */
export function readModelConfig(env = process.env, cloudOrder = ['ragQuery', 'mealPlan']) {
	const fromEnv = {
		apiKey: env.AI_API_KEY || env.DASHSCOPE_API_KEY || env.OPENAI_API_KEY || '',
		baseUrl: env.AI_API_URL || env.AI_BASE_URL || env.OPENAI_BASE_URL || '',
		model: env.AI_MODEL || ''
	}
	const fromLocal = readLocalConfig(path.join(ROOT, 'server/config.local.js'))
	const fromCloud = readCloudFunctionConfig(cloudOrder)

	const apiKey = fromEnv.apiKey || fromLocal.apiKey || fromCloud.apiKey || ''
	const baseUrl = fromEnv.baseUrl || fromLocal.baseUrl || fromCloud.baseUrl || 'https://api.hcnsec.cn/v1'
	const model = fromEnv.model || fromLocal.model || fromCloud.model || 'qwen4-35b-a3b'
	const visionModel = env.AI_VISION_MODEL || fromLocal.visionModel || fromCloud.visionModel || 'qwen4-35b-a3b'

	if (!apiKey || !baseUrl || !model) {
		return {
			ok: false,
			reason:
				'未找到模型网关配置。请设置环境变量 AI_API_KEY / AI_API_URL / AI_MODEL，' +
				'或在 server/config.local.js 中写入 { apiKey, baseUrl, model }。'
		}
	}
	return { ok: true, apiKey, baseUrl: baseUrl.replace(/\/+$/, ''), model, visionModel }
}

/**
 * 选菜专用配置：优先读 mealPlan 自己的云函数配置，
 * 避免 ragQuery 的问答模型调整连带换掉选菜模型。
 */
export function readMealModelConfig(env = process.env) {
	return readModelConfig(env, ['mealPlan', 'ragQuery'])
}

/** 读取一份 CommonJS 格式的本地配置；不存在或格式错误一律返回空对象 */
function readLocalConfig(file) {
	try {
		if (!fs.existsSync(file)) return {}
		// config.local.js 由本仓库自己维护，内容是 module.exports = {...}，
		// 用 createRequire 读比 eval 更安全，也能命中模块缓存
		return pickConfig(require(file))
	} catch {
		return {}
	}
}

/** 复用云函数的本地配置，避免同一份密钥在仓库里存两处 */
function readCloudFunctionConfig(functionNames = ['ragQuery', 'mealPlan']) {
	try {
		const dirs = fs
			.readdirSync(ROOT, { withFileTypes: true })
			.filter((e) => e.isDirectory() && e.name.startsWith('uniCloud-'))
			.map((e) => e.name)
		for (const functionName of functionNames) {
			for (const dir of dirs) {
				const file = path.join(ROOT, dir, 'cloudfunctions', functionName, 'config.local.js')
				if (fs.existsSync(file)) {
					const cfg = readLocalConfig(file)
					if (cfg.apiKey) return cfg
				}
			}
		}
	} catch {
		/* 目录结构变化时静默跳过，由调用方统一报"未配置" */
	}
	return {}
}

function pickConfig(raw) {
	if (!raw || typeof raw !== 'object') return {}
	return {
		apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
		baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : '',
		model: typeof raw.model === 'string' ? raw.model : '',
		visionModel: typeof raw.visionModel === 'string' ? raw.visionModel : ''
	}
}
