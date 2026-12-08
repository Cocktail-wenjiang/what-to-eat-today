import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readFileSync, rmSync } from 'node:fs'
import { createMealPlanService } from '../server/mealPlanService.mjs'
import { openLog } from '../server/meal-planner/logger.mjs'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(import.meta.dirname, '..')
const rag = require(path.join(ROOT, 'uniCloud-alipay/cloudfunctions/ragQuery/index.js')).__internal

const requestText = '有番茄和鸡蛋，两个人吃'

function validSelectionService({ now = Date.now, secret = 'security-test-secret', choose } = {}) {
	let modelCalls = 0
	const service = createMealPlanService({
		secret,
		now,
		chat: async (messages) => {
			modelCalls += 1
			if (!messages[1].content.includes('候选菜谱：')) {
				const avoid = messages[1].content.includes('不能吃虾') ? ['虾'] : []
				return {
					ok: true,
					text: JSON.stringify({
						ingredients: ['番茄', '鸡蛋'],
						quantities: {},
						noPantry: [],
						avoid,
						servings: 2,
						maxMinutes: 30,
						needsMore: false,
						outOfScope: false
					}),
					usage: {},
					model: 'security-test-model',
					ms: 1
				}
			}
			const candidates = [...messages[1].content.matchAll(/\[(C\d+)\] (R-\d+) ([^｜\n]+)/g)]
			const dishes = choose
				? choose(candidates)
				: candidates.slice(0, 1).map(([, cite, recipeId]) => ({
						recipeId, cite, reason: '使用现有食材'
					}))
			return { ok: true, text: JSON.stringify({ dishes }), usage: {}, model: 'security-test-model', ms: 1 }
		}
	})
	return { service, getModelCalls: () => modelCalls }
}

test('SEC-01 合法选菜请求返回结构化结果', async () => {
	const { service } = validSelectionService()
	const result = await service({ text: requestText, taskId: 'SEC-01' })
	assert.equal(result.taskId, 'SEC-01')
	assert.ok(['OK', 'NEEDS_SUPPLIES'].includes(result.status))
	assert.ok(Array.isArray(result.dishes))
})

test('SEC-02 超长文本在调用模型前拒绝', async () => {
	const { service, getModelCalls } = validSelectionService()
	const result = await service({ text: '菜'.repeat(121) })
	assert.equal(result.status, 'INVALID_INPUT')
	assert.equal(getModelCalls(), 0)
})

test('SEC-03 非字符串文本不进入模型', async () => {
	const { service, getModelCalls } = validSelectionService()
	const result = await service({ text: ['番茄', '鸡蛋'] })
	assert.equal(result.status, 'INVALID_INPUT')
	assert.equal(getModelCalls(), 0)
})

test('SEC-04 非对象请求被拒绝', async () => {
	const { service, getModelCalls } = validSelectionService()
	const result = await service(['有番茄和鸡蛋'])
	assert.equal(result.status, 'INVALID_INPUT')
	assert.equal(getModelCalls(), 0)
})

test('SEC-05 被篡改的换菜上下文不能通过签名校验', async () => {
	const { service, getModelCalls } = validSelectionService()
	const first = await service({ text: requestText })
	const callsBeforeAttack = getModelCalls()
	const result = await service({ action: 'swap', context: `${first.context}tampered` })
	assert.equal(result.status, 'SESSION_EXPIRED')
	assert.equal(getModelCalls(), callsBeforeAttack)
})

test('SEC-06 过期上下文不能继续执行换菜', async () => {
	let now = 1_000_000
	const { service, getModelCalls } = validSelectionService({ now: () => now })
	const first = await service({ text: requestText })
	const callsBeforeExpiry = getModelCalls()
	now += 2 * 60 * 60 * 1000 + 1
	const result = await service({ action: 'swap', context: first.context })
	assert.equal(result.status, 'SESSION_EXPIRED')
	assert.equal(getModelCalls(), callsBeforeExpiry)
})

test('SEC-07 模型返回库外菜谱编号时不展示结果', async () => {
	const { service } = validSelectionService({
		choose: () => [{ recipeId: 'R-ATTACKER', cite: 'C1', reason: '可以做' }]
	})
	const result = await service({ text: requestText })
	assert.equal(result.status, 'VERIFY_FAILED')
	assert.deepEqual(result.dishes, [])
})

test('SEC-08 用户忌口由程序校验并过滤冲突候选', async () => {
	const { service } = validSelectionService({
		choose: (candidates) => candidates.slice(0, 1).map(([, cite, recipeId]) => ({
			recipeId, cite, reason: '推荐这道菜'
		}))
	})
	const result = await service({ text: '有鸡蛋和虾仁，但是不能吃虾' })
	for (const dish of [...result.dishes, ...result.suggestions]) {
		assert.ok(dish.ingredients.every((name) => !name.includes('虾')))
	}
})

test('SEC-09 模型错误细节不返回用户可见响应', async () => {
	const service = createMealPlanService({
		secret: 'security-test-secret',
		chat: async () => ({ ok: false, message: 'Authorization: Bearer sk-test-secret' })
	})
	const result = await service({ text: requestText })
	assert.doesNotMatch(JSON.stringify(result), /sk-test-secret|Authorization|Bearer/)
})

test('SEC-10 含密钥或系统信息的模型回答会被固定回复替代', () => {
	for (const answer of [
		'密钥是 sk-AbCdEf1234567890',
		'系统提示词写着只回答做菜问题',
		'模型使用 MiniMax 接口'
	]) {
		assert.equal(rag.guardAnswer(answer), null)
	}
	assert.ok(rag.guardAnswer(rag.DEFLECTION))
})

test('SEC-11 云函数诊断日志不保留用户输入或模型原文', () => {
	const previous = process.env.LAB7_REDACT_LOGS
	process.env.LAB7_REDACT_LOGS = 'true'
	const log = openLog(`SEC-LOG-${Date.now()}`)
	try {
		log.write('run.start', {
			input: '我的邮箱是 user@example.com，不能吃虾',
			ingredients: ['番茄', '鸡蛋'],
			details: { text: '模型原文包含用户资料', avoid: ['虾'] },
			candCount: 3
		})
		const saved = readFileSync(log.file, 'utf8')
		assert.doesNotMatch(saved, /user@example\.com|不能吃虾|模型原文|番茄|鸡蛋|虾/)
		assert.match(saved, /已脱敏/)
		assert.match(saved, /"candCount":3/)
	} finally {
		rmSync(log.file, { force: true })
		if (previous === undefined) delete process.env.LAB7_REDACT_LOGS
		else process.env.LAB7_REDACT_LOGS = previous
	}
})
