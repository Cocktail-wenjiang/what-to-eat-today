const os = require('node:os')
const path = require('node:path')
const { createHmac } = require('node:crypto')

// 云端只写临时目录；runtime 内是构建脚本复制的项目源码。
process.env.LAB7_OUTPUT_DIR = path.join(os.tmpdir(), 'meal-plan')
process.env.LAB7_REDACT_LOGS = 'true'
const runtime = Promise.all([
	import('./runtime/server/mealPlanService.mjs'),
	import('./runtime/server/mealModel.mjs'),
	import('./runtime/server/meal-planner/config.mjs')
])

exports.main = async (event) => {
	let local = {}
	try { local = require('./config.local.js') } catch {}
	const config = {
		apiKey: process.env.AI_API_KEY || local.apiKey || '',
		baseUrl: process.env.AI_API_URL || local.baseUrl || 'https://api.hcnsec.cn/v1',
		model: process.env.AI_MODEL || local.model || 'MiniMax-M3.1-Flash'
	}
	const [{ createMealPlanService }, { createBudgetedChat }, { MODEL_CHAIN }] = await runtime
	const secret = process.env.MEAL_SESSION_SECRET || local.sessionSecret ||
		createHmac('sha256', config.apiKey || 'unconfigured').update('meal-plan-session-v1').digest('hex')
	const chat = createBudgetedChat({ config, models: config.model ? [config.model, ...MODEL_CHAIN.filter((m) => m !== config.model)] : MODEL_CHAIN })
	return createMealPlanService({ chat, secret })(event)
}
